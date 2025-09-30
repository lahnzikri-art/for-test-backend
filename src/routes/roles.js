const express = require('express');
const Joi = require('joi');
const { pool } = require('../database/connection');
const { asyncHandler, ValidationError, NotFoundError } = require('../middleware/errorHandler');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

// Validation schemas
const createRoleSchema = Joi.object({
  name: Joi.string().alphanum().min(2).max(50).required(),
  description: Joi.string().max(255).allow(''),
  menuAccess: Joi.array().items(Joi.object({
    menuId: Joi.number().required(),
    canView: Joi.boolean().default(false),
    canCreate: Joi.boolean().default(false),
    canEdit: Joi.boolean().default(false),
    canDelete: Joi.boolean().default(false)
  })).default([])
});

const updateRoleSchema = Joi.object({
  name: Joi.string().alphanum().min(2).max(50),
  description: Joi.string().max(255).allow(''),
  isActive: Joi.boolean(),
  menuAccess: Joi.array().items(Joi.object({
    menuId: Joi.number().required(),
    canView: Joi.boolean().default(false),
    canCreate: Joi.boolean().default(false),
    canEdit: Joi.boolean().default(false),
    canDelete: Joi.boolean().default(false)
  }))
});

/**
 * @route GET /api/roles
 * @desc Get all roles
 * @access Private - Admin
 */
router.get('/', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const rolesQuery = await pool.query(`
    SELECT
      r.id, r.name, r.description, r.is_active, r.created_at,
      COUNT(ur.user_id) as user_count
    FROM roles r
    LEFT JOIN user_roles ur ON r.id = ur.role_id
    GROUP BY r.id, r.name, r.description, r.is_active, r.created_at
    ORDER BY r.name
  `);

  res.status(200).json({
    success: true,
    data: rolesQuery.rows
  });
}));

/**
 * @route GET /api/roles/:id
 * @desc Get role by ID with menu access
 * @access Private - Admin
 */
router.get('/:id', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Get role details
  const roleQuery = await pool.query(
    'SELECT * FROM roles WHERE id = $1',
    [id]
  );

  if (roleQuery.rows.length === 0) {
    throw new NotFoundError('Role not found');
  }

  // Get menu access for this role
  const menuAccessQuery = await pool.query(`
    SELECT
      m.id, m.name, m.path, m.icon, m.parent_id, m.sort_order,
      rm.can_view, rm.can_create, rm.can_edit, rm.can_delete
    FROM menus m
    LEFT JOIN role_menus rm ON m.id = rm.menu_id AND rm.role_id = $1
    WHERE m.is_active = true
    ORDER BY m.parent_id NULLS FIRST, m.sort_order, m.name
  `, [id]);

  const role = roleQuery.rows[0];
  role.menuAccess = menuAccessQuery.rows;

  res.status(200).json({
    success: true,
    data: role
  });
}));

/**
 * @route POST /api/roles
 * @desc Create new role
 * @access Private - Admin
 */
router.post('/', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { error, value } = createRoleSchema.validate(req.body);
  if (error) {
    throw new ValidationError(error.details[0].message);
  }

  const { name, description, menuAccess } = value;

  // Check if role name already exists
  const existingRole = await pool.query(
    'SELECT id FROM roles WHERE name = $1',
    [name]
  );

  if (existingRole.rows.length > 0) {
    return res.status(409).json({
      success: false,
      message: 'Role name already exists'
    });
  }

  // Start transaction
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Create role
    const roleResult = await client.query(
      'INSERT INTO roles (name, description) VALUES ($1, $2) RETURNING id',
      [name, description || '']
    );

    const roleId = roleResult.rows[0].id;

    // Set menu access permissions
    if (menuAccess && menuAccess.length > 0) {
      for (const access of menuAccess) {
        await client.query(
          'INSERT INTO role_menus (role_id, menu_id, can_view, can_create, can_edit, can_delete) VALUES ($1, $2, $3, $4, $5, $6)',
          [roleId, access.menuId, access.canView, access.canCreate, access.canEdit, access.canDelete]
        );
      }
    }

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      message: 'Role created successfully',
      data: { id: roleId }
    });

  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

/**
 * @route PUT /api/roles/:id
 * @desc Update role
 * @access Private - Admin
 */
router.put('/:id', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;

  const { error, value } = updateRoleSchema.validate(req.body);
  if (error) {
    throw new ValidationError(error.details[0].message);
  }

  const { name, description, isActive, menuAccess } = value;

  // Check if new name conflicts with existing role
  if (name) {
    const existingRole = await pool.query(
      'SELECT id FROM roles WHERE name = $1 AND id != $2',
      [name, id]
    );

    if (existingRole.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Role name already exists'
      });
    }
  }

  // Start transaction
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Update role
    const updateFields = [];
    const updateValues = [];
    let paramIndex = 1;

    if (name) {
      updateFields.push(`name = $${paramIndex}`);
      updateValues.push(name);
      paramIndex++;
    }

    if (description !== undefined) {
      updateFields.push(`description = $${paramIndex}`);
      updateValues.push(description);
      paramIndex++;
    }

    if (isActive !== undefined) {
      updateFields.push(`is_active = $${paramIndex}`);
      updateValues.push(isActive);
      paramIndex++;
    }

    updateFields.push(`updated_at = CURRENT_TIMESTAMP`);

    if (updateFields.length > 0) {
      updateValues.push(id);
      await client.query(
        `UPDATE roles SET ${updateFields.join(', ')} WHERE id = $${paramIndex}`,
        updateValues
      );
    }

    // Update menu access if provided
    if (menuAccess) {
      // Remove existing menu access
      await client.query('DELETE FROM role_menus WHERE role_id = $1', [id]);

      // Add new menu access permissions
      for (const access of menuAccess) {
        await client.query(
          'INSERT INTO role_menus (role_id, menu_id, can_view, can_create, can_edit, can_delete) VALUES ($1, $2, $3, $4, $5, $6)',
          [id, access.menuId, access.canView, access.canCreate, access.canEdit, access.canDelete]
        );
      }
    }

    await client.query('COMMIT');

    res.status(200).json({
      success: true,
      message: 'Role updated successfully'
    });

  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

/**
 * @route DELETE /api/roles/:id
 * @desc Delete role
 * @access Private - Admin
 */
router.delete('/:id', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Check if role has users assigned
  const userCountQuery = await pool.query(
    'SELECT COUNT(*) as count FROM user_roles WHERE role_id = $1',
    [id]
  );

  if (parseInt(userCountQuery.rows[0].count) > 0) {
    return res.status(400).json({
      success: false,
      message: 'Cannot delete role that has users assigned'
    });
  }

  const result = await pool.query('DELETE FROM roles WHERE id = $1', [id]);

  if (result.rowCount === 0) {
    throw new NotFoundError('Role not found');
  }

  res.status(200).json({
    success: true,
    message: 'Role deleted successfully'
  });
}));

/**
 * @route GET /api/roles/:id/menus
 * @desc Get menus accessible by role
 * @access Private - Admin
 */
router.get('/:id/menus', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;

  const menusQuery = await pool.query(`
    SELECT
      m.id, m.name, m.path, m.icon, m.parent_id, m.sort_order,
      rm.can_view, rm.can_create, rm.can_edit, rm.can_delete
    FROM menus m
    LEFT JOIN role_menus rm ON m.id = rm.menu_id AND rm.role_id = $1
    WHERE m.is_active = true
    ORDER BY m.parent_id NULLS FIRST, m.sort_order, m.name
  `, [id]);

  // Build hierarchical menu structure
  const buildMenuTree = (menus, parentId = null) => {
    return menus
      .filter(menu => menu.parent_id === parentId)
      .map(menu => ({
        ...menu,
        children: buildMenuTree(menus, menu.id)
      }));
  };

  const menuTree = buildMenuTree(menusQuery.rows);

  res.status(200).json({
    success: true,
    data: menuTree
  });
}));

module.exports = router;
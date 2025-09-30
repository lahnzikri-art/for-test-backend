const express = require('express');
const Joi = require('joi');
const { pool } = require('../database/connection');
const { asyncHandler, ValidationError, NotFoundError } = require('../middleware/errorHandler');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

// Validation schemas
const createMenuSchema = Joi.object({
  name: Joi.string().min(2).max(100).required(),
  path: Joi.string().max(255).allow(''),
  icon: Joi.string().max(50).allow(''),
  parentId: Joi.number().allow(null),
  sortOrder: Joi.number().default(0)
});

const updateMenuSchema = Joi.object({
  name: Joi.string().min(2).max(100),
  path: Joi.string().max(255).allow(''),
  icon: Joi.string().max(50).allow(''),
  parentId: Joi.number().allow(null),
  sortOrder: Joi.number(),
  isActive: Joi.boolean()
});

/**
 * @route GET /api/menus
 * @desc Get all menus in hierarchical structure
 * @access Private - Admin
 */
router.get('/', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const menusQuery = await pool.query(`
    SELECT
      m.id, m.name, m.path, m.icon, m.parent_id, m.sort_order, m.is_active, m.created_at,
      (SELECT COUNT(*) FROM menus sub WHERE sub.parent_id = m.id) as children_count
    FROM menus m
    ORDER BY m.parent_id NULLS FIRST, m.sort_order, m.name
  `);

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

/**
 * @route GET /api/menus/flat
 * @desc Get all menus in flat structure (for dropdowns, etc.)
 * @access Private - Admin
 */
router.get('/flat', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const menusQuery = await pool.query(`
    SELECT
      m.id, m.name, m.path, m.icon, m.parent_id, m.sort_order, m.is_active,
      COALESCE(parent.name, 'Root') as parent_name
    FROM menus m
    LEFT JOIN menus parent ON m.parent_id = parent.id
    WHERE m.is_active = true
    ORDER BY m.parent_id NULLS FIRST, m.sort_order, m.name
  `);

  res.status(200).json({
    success: true,
    data: menusQuery.rows
  });
}));

/**
 * @route GET /api/menus/user-access
 * @desc Get menus accessible by current user based on their role
 * @access Private
 */
router.get('/user-access', authenticateToken, asyncHandler(async (req, res) => {
  if (!req.user || !req.user.id) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required'
    });
  }

  if (!req.user.activeRoleId) {
    return res.status(400).json({
      success: false,
      message: 'Active role not set. Please login again with a role selection.'
    });
  }

  const menusQuery = await pool.query(`
    SELECT DISTINCT
      m.id, m.name, m.path, m.icon, m.parent_id, m.sort_order
    FROM menus m
    INNER JOIN role_menus rm ON m.id = rm.menu_id
    WHERE rm.role_id = $1
      AND m.is_active = true
      AND rm.can_view = true
    ORDER BY m.parent_id NULLS FIRST, m.sort_order, m.name
  `, [req.user.activeRoleId]);

  // tree menus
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

/**
 * @route GET /api/menus/:id
 * @desc Get menu by ID
 * @access Private - Admin
 */
router.get('/:id', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;

  const menuQuery = await pool.query(`
    SELECT
      m.id, m.name, m.path, m.icon, m.parent_id, m.sort_order, m.is_active, m.created_at,
      parent.name as parent_name,
      (SELECT COUNT(*) FROM menus sub WHERE sub.parent_id = m.id) as children_count
    FROM menus m
    LEFT JOIN menus parent ON m.parent_id = parent.id
    WHERE m.id = $1
  `, [id]);

  if (menuQuery.rows.length === 0) {
    throw new NotFoundError('Menu not found');
  }

  res.status(200).json({
    success: true,
    data: menuQuery.rows[0]
  });
}));

/**
 * @route POST /api/menus
 * @desc Create new menu
 * @access Private - Admin
 */
router.post('/', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { error, value } = createMenuSchema.validate(req.body);
  if (error) {
    throw new ValidationError(error.details[0].message);
  }

  const { name, path, icon, parentId, sortOrder } = value;

  // Validate parent exists if provided
  if (parentId) {
    const parentQuery = await pool.query(
      'SELECT id FROM menus WHERE id = $1 AND is_active = true',
      [parentId]
    );

    if (parentQuery.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Parent menu not found'
      });
    }
  }

  const result = await pool.query(
    'INSERT INTO menus (name, path, icon, parent_id, sort_order) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [name, path || '', icon || '', parentId, sortOrder]
  );

  res.status(201).json({
    success: true,
    message: 'Menu created successfully',
    data: { id: result.rows[0].id }
  });
}));

/**
 * @route PUT /api/menus/:id
 * @desc Update menu
 * @access Private - Admin
 */
router.put('/:id', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;

  const { error, value } = updateMenuSchema.validate(req.body);
  if (error) {
    throw new ValidationError(error.details[0].message);
  }

  const { name, path, icon, parentId, sortOrder, isActive } = value;

  // Validate parent exists if provided
  if (parentId) {
    const parentQuery = await pool.query(
      'SELECT id FROM menus WHERE id = $1 AND is_active = true',
      [parentId]
    );

    if (parentQuery.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Parent menu not found'
      });
    }
  }

  // Prevent circular reference
  if (parentId) {
    const childQuery = await pool.query(
      'SELECT id FROM menus WHERE id = $1 AND parent_id = $2',
      [id, parentId]
    );

    if (childQuery.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot set parent as child of itself'
      });
    }
  }

  // Update menu
  const updateFields = [];
  const updateValues = [];
  let paramIndex = 1;

  if (name) {
    updateFields.push(`name = $${paramIndex}`);
    updateValues.push(name);
    paramIndex++;
  }

  if (path !== undefined) {
    updateFields.push(`path = $${paramIndex}`);
    updateValues.push(path);
    paramIndex++;
  }

  if (icon !== undefined) {
    updateFields.push(`icon = $${paramIndex}`);
    updateValues.push(icon);
    paramIndex++;
  }

  if (parentId !== undefined) {
    updateFields.push(`parent_id = $${paramIndex}`);
    updateValues.push(parentId);
    paramIndex++;
  }

  if (sortOrder !== undefined) {
    updateFields.push(`sort_order = $${paramIndex}`);
    updateValues.push(sortOrder);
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
    const result = await pool.query(
      `UPDATE menus SET ${updateFields.join(', ')} WHERE id = $${paramIndex}`,
      updateValues
    );

    if (result.rowCount === 0) {
      throw new NotFoundError('Menu not found');
    }
  }

  res.status(200).json({
    success: true,
    message: 'Menu updated successfully'
  });
}));

/**
 * @route DELETE /api/menus/:id
 * @desc Delete menu
 * @access Private - Admin
 */
router.delete('/:id', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Check if menu has children
  const childrenQuery = await pool.query(
    'SELECT COUNT(*) as count FROM menus WHERE parent_id = $1',
    [id]
  );

  if (parseInt(childrenQuery.rows[0].count) > 0) {
    return res.status(400).json({
      success: false,
      message: 'Cannot delete menu that has child menus'
    });
  }

  const result = await pool.query('DELETE FROM menus WHERE id = $1', [id]);

  if (result.rowCount === 0) {
    throw new NotFoundError('Menu not found');
  }

  res.status(200).json({
    success: true,
    message: 'Menu deleted successfully'
  });
}));

/**
 * @route POST /api/menus/reorder
 * @desc Reorder menus
 * @access Private - Admin
 */
router.post('/reorder', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { menuOrders } = req.body;

  if (!Array.isArray(menuOrders)) {
    return res.status(400).json({
      success: false,
      message: 'menuOrders must be an array'
    });
  }

  // Start transaction
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Update sort orders
    for (const item of menuOrders) {
      await client.query(
        'UPDATE menus SET sort_order = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [item.sortOrder, item.id]
      );
    }

    await client.query('COMMIT');

    res.status(200).json({
      success: true,
      message: 'Menus reordered successfully'
    });

  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

module.exports = router;
const express = require('express');
const bcrypt = require('bcryptjs');
const Joi = require('joi');
const { pool } = require('../database/connection');
const { asyncHandler, ValidationError, NotFoundError } = require('../middleware/errorHandler');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

// Validation schemas
const createUserSchema = Joi.object({
  username: Joi.string().alphanum().min(3).max(50).required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(6).required(),
  fullName: Joi.string().min(2).max(100).required(),
  roleIds: Joi.array().items(Joi.number()).min(1).required()
});

const updateUserSchema = Joi.object({
  email: Joi.string().email(),
  fullName: Joi.string().min(2).max(100),
  isActive: Joi.boolean(),
  roleIds: Joi.array().items(Joi.number()).min(1)
});

const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().required(),
  newPassword: Joi.string().min(6).required()
});

/**
 * @route GET /api/users
 * @desc Get all users (Admin only)
 * @access Private - Admin
 */
router.get('/', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { page = 1, limit = 10, search = '' } = req.query;

  const offset = (page - 1) * limit;

  let whereClause = '';
  let params = [];
  let paramIndex = 1;

  if (search) {
    whereClause = `WHERE u.username ILIKE $${paramIndex} OR u.email ILIKE $${paramIndex} OR u.full_name ILIKE $${paramIndex}`;
    params.push(`%${search}%`);
    paramIndex++;
  }

  const query = `
    SELECT
      u.id, u.username, u.email, u.full_name, u.is_active, u.created_at,
      ARRAY_AGG(r.name) as roles,
      ARRAY_AGG(r.id) as role_ids
    FROM users u
    LEFT JOIN user_roles ur ON u.id = ur.user_id
    LEFT JOIN roles r ON ur.role_id = r.id AND r.is_active = true
    ${whereClause}
    GROUP BY u.id, u.username, u.email, u.full_name, u.is_active, u.created_at
    ORDER BY u.created_at DESC
    LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
  `;

  params.push(limit, offset);

  const users = await pool.query(query, params);

  // Get total count
  const countQuery = `
    SELECT COUNT(*) as total
    FROM users u
    ${whereClause}
  `;

  const totalResult = await pool.query(countQuery, params.slice(0, -2));
  const total = parseInt(totalResult.rows[0].total);

  res.status(200).json({
    success: true,
    data: {
      users: users.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    }
  });
}));

/**
 * @route GET /api/users/:id
 * @desc Get user by ID
 * @access Private - Admin or Self
 */
router.get('/:id', authenticateToken, asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Users can only view their own profile unless they're admin
  if (req.user.id !== parseInt(id) && !req.user.roles.includes('admin')) {
    return res.status(403).json({
      success: false,
      message: 'Access denied'
    });
  }

  const userQuery = await pool.query(`
    SELECT
      u.id, u.username, u.email, u.full_name, u.is_active, u.created_at,
      ARRAY_AGG(r.name) as roles,
      ARRAY_AGG(r.id) as role_ids
    FROM users u
    LEFT JOIN user_roles ur ON u.id = ur.user_id
    LEFT JOIN roles r ON ur.role_id = r.id AND r.is_active = true
    WHERE u.id = $1
    GROUP BY u.id, u.username, u.email, u.full_name, u.is_active, u.created_at
  `, [id]);

  if (userQuery.rows.length === 0) {
    throw new NotFoundError('User not found');
  }

  res.status(200).json({
    success: true,
    data: userQuery.rows[0]
  });
}));

/**
 * @route POST /api/users
 * @desc Create new user (Admin only)
 * @access Private - Admin
 */
router.post('/', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { error, value } = createUserSchema.validate(req.body);
  if (error) {
    throw new ValidationError(error.details[0].message);
  }

  const { username, email, password, fullName, roleIds } = value;

  // Check if username or email already exists
  const existingUser = await pool.query(
    'SELECT id FROM users WHERE username = $1 OR email = $2',
    [username, email]
  );

  if (existingUser.rows.length > 0) {
    return res.status(409).json({
      success: false,
      message: 'Username or email already exists'
    });
  }

  // Hash password
  const saltRounds = 12;
  const passwordHash = await bcrypt.hash(password, saltRounds);

  // Start transaction
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Create user
    const userResult = await client.query(
      'INSERT INTO users (username, email, password_hash, full_name) VALUES ($1, $2, $3, $4) RETURNING id',
      [username, email, passwordHash, fullName]
    );

    const userId = userResult.rows[0].id;

    // Assign roles
    for (const roleId of roleIds) {
      await client.query(
        'INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)',
        [userId, roleId]
      );
    }

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: { id: userId }
    });

  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

/**
 * @route PUT /api/users/:id
 * @desc Update user (Admin or Self)
 * @access Private - Admin or Self
 */
router.put('/:id', authenticateToken, asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Users can only update their own profile unless they're admin
  if (req.user.id !== parseInt(id) && !req.user.roles.includes('admin')) {
    return res.status(403).json({
      success: false,
      message: 'Access denied'
    });
  }

  const { error, value } = updateUserSchema.validate(req.body);
  if (error) {
    throw new ValidationError(error.details[0].message);
  }

  const { email, fullName, isActive, roleIds } = value;

  // Check if email already exists (for different user)
  if (email) {
    const existingUser = await pool.query(
      'SELECT id FROM users WHERE email = $1 AND id != $2',
      [email, id]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Email already exists'
      });
    }
  }

  // Start transaction
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Update user
    const updateFields = [];
    const updateValues = [];
    let paramIndex = 1;

    if (email) {
      updateFields.push(`email = $${paramIndex}`);
      updateValues.push(email);
      paramIndex++;
    }

    if (fullName) {
      updateFields.push(`full_name = $${paramIndex}`);
      updateValues.push(fullName);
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
        `UPDATE users SET ${updateFields.join(', ')} WHERE id = $${paramIndex}`,
        updateValues
      );
    }

    // Update roles if provided
    if (roleIds && req.user.roles.includes('admin')) {
      // Remove existing roles
      await client.query('DELETE FROM user_roles WHERE user_id = $1', [id]);

      // Add new roles
      for (const roleId of roleIds) {
        await client.query(
          'INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)',
          [id, roleId]
        );
      }
    }

    await client.query('COMMIT');

    res.status(200).json({
      success: true,
      message: 'User updated successfully'
    });

  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

/**
 * @route PUT /api/users/:id/password
 * @desc Change user password (Admin or Self)
 * @access Private - Admin or Self
 */
router.put('/:id/password', authenticateToken, asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Users can only change their own password unless they're admin
  if (req.user.id !== parseInt(id) && !req.user.roles.includes('admin')) {
    return res.status(403).json({
      success: false,
      message: 'Access denied'
    });
  }

  const { error, value } = changePasswordSchema.validate(req.body);
  if (error) {
    throw new ValidationError(error.details[0].message);
  }

  const { currentPassword, newPassword } = value;

  // Get current user data
  const userQuery = await pool.query(
    'SELECT password_hash FROM users WHERE id = $1',
    [id]
  );

  if (userQuery.rows.length === 0) {
    throw new NotFoundError('User not found');
  }

  // Verify current password (only if user is changing their own password)
  if (req.user.id === parseInt(id)) {
    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, userQuery.rows[0].password_hash);
    if (!isCurrentPasswordValid) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect'
      });
    }
  }

  // Hash new password
  const saltRounds = 12;
  const newPasswordHash = await bcrypt.hash(newPassword, saltRounds);

  // Update password
  await pool.query(
    'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
    [newPasswordHash, id]
  );

  res.status(200).json({
    success: true,
    message: 'Password changed successfully'
  });
}));

/**
 * @route DELETE /api/users/:id
 * @desc Delete user (Admin only)
 * @access Private - Admin
 */
router.delete('/:id', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Prevent admin from deleting themselves
  if (req.user.id === parseInt(id)) {
    return res.status(400).json({
      success: false,
      message: 'Cannot delete your own account'
    });
  }

  const result = await pool.query('DELETE FROM users WHERE id = $1', [id]);

  if (result.rowCount === 0) {
    throw new NotFoundError('User not found');
  }

  res.status(200).json({
    success: true,
    message: 'User deleted successfully'
  });
}));

module.exports = router;
const express = require('express');
const bcrypt = require('bcryptjs');
const Joi = require('joi');
const { pool } = require('../database/connection');
const JWTUtils = require('../utils/jwt');
const { asyncHandler, ValidationError } = require('../middleware/errorHandler');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

const buildRoleList = (roles = [], roleIds = []) => {
  return roles.reduce((acc, roleName, index) => {
    const rawRoleId = roleIds[index];
    const roleId = typeof rawRoleId === 'string' ? parseInt(rawRoleId, 10) : rawRoleId;
    if (roleName && roleId !== null && roleId !== undefined && !Number.isNaN(roleId)) {
      acc.push({ id: roleId, name: roleName });
    }
    return acc;
  }, []);
};

// Validation schemas
const loginSchema = Joi.object({
  username: Joi.string().required().messages({
    'any.required': 'Username is required'
  }),
  password: Joi.string().required().messages({
    'any.required': 'Password is required'
  })
});

const refreshTokenSchema = Joi.object({
  refreshToken: Joi.string().required().messages({
    'any.required': 'Refresh token is required'
  })
});

const loginWithRoleSchema = Joi.object({
  username: Joi.string().required().messages({
    'any.required': 'Username is required'
  }),
  password: Joi.string().required().messages({
    'any.required': 'Password is required'
  }),
  selectedRoleId: Joi.number().integer().required().messages({
    'any.required': 'Selected role ID is required',
    'number.base': 'Selected role ID must be a number',
    'number.integer': 'Selected role ID must be an integer'
  })
});

/**
 * @route POST /api/auth/login
 * @desc Login user and return JWT tokens
 * @access Public
 */
router.post('/login', asyncHandler(async (req, res) => {
  // Validate req body
  const { error, value } = loginSchema.validate(req.body);
  if (error) {
    throw new ValidationError(error.details[0].message);
  }

  const { username, password } = value;

  // Find user roles
  const userQuery = await pool.query(`
    SELECT
      u.id, u.username, u.email, u.password_hash, u.full_name, u.is_active,
      ARRAY_AGG(r.name) as roles,
      ARRAY_AGG(r.id) as role_ids
    FROM users u
    LEFT JOIN user_roles ur ON u.id = ur.user_id
    LEFT JOIN roles r ON ur.role_id = r.id AND r.is_active = true
    WHERE u.username = $1 AND u.is_active = true
    GROUP BY u.id, u.username, u.email, u.password_hash, u.full_name, u.is_active
  `, [username]);

  if (userQuery.rows.length === 0) {
    return res.status(401).json({
      success: false,
      message: 'Invalid username or password'
    });
  }

  const user = userQuery.rows[0];

  // check verify password
  const isPasswordValid = await bcrypt.compare(password, user.password_hash);
  if (!isPasswordValid) {
    return res.status(401).json({
      success: false,
      message: 'Invalid username or password'
    });
  }

  // Check if user has multiple roles
  const availableRoles = buildRoleList(user.roles || [], user.role_ids || []);

  if (availableRoles.length > 1) {
    // Return available roles for selection
    return res.status(200).json({
      success: true,
      message: 'Multiple roles found',
      data: {
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          fullName: user.full_name
        },
        roles: availableRoles,
        requiresRoleSelection: true
      }
    });
  }

  // Single role - generate tokens and login
  const [activeRole] = availableRoles;
  const tokenPayload = {
    userId: user.id,
    username: user.username,
    role: activeRole ? activeRole.name : 'guest',
    roleId: activeRole ? activeRole.id : null
  };

  const tokens = JWTUtils.generateTokenPair(tokenPayload);

  // Store refresh token in database
  const tokenHash = JWTUtils.hashToken(tokens.refreshToken);
  await pool.query(
    'INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [user.id, tokenHash, new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)] // 7 days validity
  );

  res.status(200).json({
    success: true,
    message: 'Login successful',
    data: {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.full_name,
        role: activeRole ? activeRole.name : 'guest',
        roleId: activeRole ? activeRole.id : null
      },
      ...tokens,
      requiresRoleSelection: false
    }
  });
}));

/**
 * @route POST /api/auth/login-with-role
 * @desc Login user with selected role
 * @access Public
 */
router.post('/login-with-role', asyncHandler(async (req, res) => {
  const { error, value } = loginWithRoleSchema.validate(req.body);
  if (error) {
    throw new ValidationError(error.details[0].message);
  }

  const { username, password, selectedRoleId } = value;

  // Find user with roles
  const userQuery = await pool.query(`
    SELECT
      u.id, u.username, u.email, u.password_hash, u.full_name, u.is_active,
      ARRAY_AGG(r.name) as roles,
      ARRAY_AGG(r.id) as role_ids
    FROM users u
    LEFT JOIN user_roles ur ON u.id = ur.user_id
    LEFT JOIN roles r ON ur.role_id = r.id AND r.is_active = true
    WHERE u.username = $1 AND u.is_active = true
    GROUP BY u.id, u.username, u.email, u.password_hash, u.full_name, u.is_active
  `, [username]);

  if (userQuery.rows.length === 0) {
    return res.status(401).json({
      success: false,
      message: 'Invalid username or password'
    });
  }

  const user = userQuery.rows[0];

  // Verify password
  const isPasswordValid = await bcrypt.compare(password, user.password_hash);
  if (!isPasswordValid) {
    return res.status(401).json({
      success: false,
      message: 'Invalid username or password'
    });
  }

  // Check if selected role is valid for this user
  const availableRoles = buildRoleList(user.roles || [], user.role_ids || []);
  const selectedRole = availableRoles.find(role => role.id === selectedRoleId);

  if (!selectedRole) {
    return res.status(400).json({
      success: false,
      message: 'Invalid role selected'
    });
  }

  // Generate tokens with selected role
  const tokenPayload = {
    userId: user.id,
    username: user.username,
    role: selectedRole.name,
    roleId: selectedRole.id
  };

  const tokens = JWTUtils.generateTokenPair(tokenPayload);

  // Store refresh token in database
  const tokenHash = JWTUtils.hashToken(tokens.refreshToken);
  await pool.query(
    'INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [user.id, tokenHash, new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)]
  );

  res.status(200).json({
    success: true,
    message: 'Login successful',
    data: {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.full_name,
        role: selectedRole.name,
        roleId: selectedRole.id
      },
      ...tokens
    }
  });
}));

/**
 * @route POST /api/auth/refresh
 * @desc Refresh access token using refresh token
 * @access Public
 */
router.post('/refresh', asyncHandler(async (req, res) => {
  const { error, value } = refreshTokenSchema.validate(req.body);
  if (error) {
    throw new ValidationError(error.details[0].message);
  }

  const { refreshToken } = value;

  // Verify refresh token
  const decoded = JWTUtils.verifyRefreshToken(refreshToken);

  // Check if refresh token exists in database
  const tokenHash = JWTUtils.hashToken(refreshToken);
  const sessionQuery = await pool.query(
    'SELECT user_id FROM user_sessions WHERE token_hash = $1 AND is_active = true AND expires_at > NOW()',
    [tokenHash]
  );

  if (sessionQuery.rows.length === 0) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired refresh token'
    });
  }

  const userId = sessionQuery.rows[0].user_id;

  // Get user with roles
  const userQuery = await pool.query(`
    SELECT
      u.id, u.username, u.email, u.full_name, u.is_active,
      ARRAY_AGG(r.name) as roles,
      ARRAY_AGG(r.id) as role_ids
    FROM users u
    LEFT JOIN user_roles ur ON u.id = ur.user_id
    LEFT JOIN roles r ON ur.role_id = r.id AND r.is_active = true
    WHERE u.id = $1 AND u.is_active = true
    GROUP BY u.id, u.username, u.email, u.full_name, u.is_active
  `, [userId]);

  if (userQuery.rows.length === 0) {
    return res.status(401).json({
      success: false,
      message: 'User not found or inactive'
    });
  }

  const user = userQuery.rows[0];
  const availableRoles = buildRoleList(user.roles || [], user.role_ids || []);
  const activeRole = decoded.roleId
    ? availableRoles.find(role => role.id === decoded.roleId)
    : availableRoles[0];

  if (decoded.roleId && !activeRole) {
    return res.status(401).json({
      success: false,
      message: 'Role is no longer assigned to the user'
    });
  }

  const fallbackRole = availableRoles[0];

  // Generate new token pair
  const tokenPayload = {
    userId: user.id,
    username: user.username,
    role: (activeRole || fallbackRole)?.name || 'guest',
    roleId: (activeRole || fallbackRole)?.id || null
  };

  const tokens = JWTUtils.generateTokenPair(tokenPayload);

  // Update refresh token in database
  await pool.query(
    'UPDATE user_sessions SET token_hash = $1, expires_at = $2 WHERE user_id = $3 AND token_hash = $4',
    [JWTUtils.hashToken(tokens.refreshToken), new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), userId, tokenHash]
  );

  res.status(200).json({
    success: true,
    message: 'Token refreshed successfully',
    data: {
      ...tokens,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.full_name,
        role: (activeRole || fallbackRole)?.name || 'guest',
        roleId: (activeRole || fallbackRole)?.id || null
      }
    }
  });
}));

/**
 * @route POST /api/auth/logout
 * @desc Logout user and invalidate tokens
 * @access Private
 */
router.post('/logout', asyncHandler(async (req, res) => {
  const authHeader = req.headers['authorization'];
  const token = JWTUtils.extractTokenFromHeader(authHeader);

  if (token) {
    try {
      const decoded = JWTUtils.verifyAccessToken(token);
      await pool.query(
        'UPDATE user_sessions SET is_active = false WHERE user_id = $1',
        [decoded.userId]
      );
    } catch (error) {
      console.error('Logout failed to verify token:', error.message);
    }
  }

  res.status(200).json({
    success: true,
    message: 'Logout successful'
  });
}));

/**
 * @route GET /api/auth/me
 * @desc Get current user information
 * @access Private
 */
router.get('/me', authenticateToken, asyncHandler(async (req, res) => {
  const userQuery = await pool.query(`
    SELECT
      u.id, u.username, u.email, u.full_name, u.created_at,
      ARRAY_AGG(r.name) as roles,
      ARRAY_AGG(r.id) as role_ids
    FROM users u
    LEFT JOIN user_roles ur ON u.id = ur.user_id
    LEFT JOIN roles r ON ur.role_id = r.id AND r.is_active = true
    WHERE u.id = $1
    GROUP BY u.id, u.username, u.email, u.full_name, u.created_at
  `, [req.user.id]);

  if (userQuery.rows.length === 0) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  const user = userQuery.rows[0];
  const availableRoles = buildRoleList(user.roles || [], user.role_ids || []);

  res.status(200).json({
    success: true,
    data: {
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.full_name,
      roles: availableRoles.map(role => role.name),
      roleIds: availableRoles.map(role => role.id),
      createdAt: user.created_at
    }
  });
}));

module.exports = router;
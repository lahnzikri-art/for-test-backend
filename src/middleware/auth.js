const JWTUtils = require('../utils/jwt');
const { pool } = require('../database/connection');

/**
 *  auth JWT token
 */
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = JWTUtils.extractTokenFromHeader(authHeader);

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access token is required'
      });
    }

    // Verify token
    const decoded = JWTUtils.verifyAccessToken(token);
    const decodedRoleId = decoded.roleId !== undefined && decoded.roleId !== null
      ? (typeof decoded.roleId === 'string' ? parseInt(decoded.roleId, 10) : decoded.roleId)
      : null;

    // Check active session for user
    const sessionQuery = await pool.query(
      'SELECT 1 FROM user_sessions WHERE user_id = $1 AND is_active = true AND expires_at > NOW() LIMIT 1',
      [decoded.userId]
    );

    if (sessionQuery.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Token has been revoked or expired'
      });
    }

    // Get user roles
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
    `, [decoded.userId]);

    if (userQuery.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'User not found or inactive'
      });
    }

    const user = userQuery.rows[0];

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

    const availableRoles = buildRoleList(user.roles || [], user.role_ids || []);
    const activeRole = decodedRoleId
      ? availableRoles.find(role => role.id === decodedRoleId)
      : availableRoles.length === 1
        ? availableRoles[0]
        : null;

    if (decodedRoleId && !activeRole) {
      return res.status(401).json({
        success: false,
        message: 'Role is no longer assigned to this user'
      });
    }

    if (!decodedRoleId && availableRoles.length > 1) {
      return res.status(401).json({
        success: false,
        message: 'Active role missing, please login again'
      });
    }

    // Assign user to req obj
    req.user = {
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.full_name,
      roles: availableRoles.map(role => role.name),
      roleIds: availableRoles.map(role => role.id),
      activeRoleId: activeRole ? activeRole.id : null,
      activeRoleName: activeRole ? activeRole.name : (decoded.role || null)
    };

    next();
  } catch (error) {
    console.error('auth error:', error.message);
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired token'
    });
  }
};

/**
 * check if user has required roles
 * @param {string|string[]} requiredRoles
 */
const authorizeRoles = (requiredRoles) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required'
        });
      }

      const userRoles = req.user.roles || [];
      const rolesToCheck = Array.isArray(requiredRoles) ? requiredRoles : [requiredRoles];

      // Check if user has any of the required roles
      const hasRequiredRole = userRoles.some(role => rolesToCheck.includes(role));

      if (!hasRequiredRole) {
        return res.status(403).json({
          success: false,
          message: 'Insufficient permissions',
          required: rolesToCheck,
          current: userRoles
        });
      }

      next();
    } catch (error) {
      console.error('Authorization error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'Authorization check failed'
      });
    }
  };
};

/**
 * check if user has access to specific menu
 * @param {string} menuName
 * @param {string} permission
 */
const checkMenuAccess = (menuName, permission = 'view') => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required'
        });
      }

      // Get menu by name
      const menuQuery = await pool.query(
        'SELECT id FROM menus WHERE name = $1 AND is_active = true',
        [menuName]
      );

      if (menuQuery.rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Menu not found'
        });
      }

      const menuId = menuQuery.rows[0].id;

      // Check user has access to this menu by roles
      const accessQuery = await pool.query(`
        SELECT rm.${permission} as has_permission
        FROM role_menus rm
        JOIN user_roles ur ON rm.role_id = ur.role_id
        WHERE ur.user_id = $1 AND rm.menu_id = $2
        LIMIT 1
      `, [req.user.id, menuId]);

      if (accessQuery.rows.length === 0 || !accessQuery.rows[0].has_permission) {
        return res.status(403).json({
          success: false,
          message: `Access denied: ${permission} permission required for ${menuName}`,
          menu: menuName,
          permission: permission
        });
      }

      next();
    } catch (error) {
      console.error('Menu access check error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'Access check failed'
      });
    }
  };
};

module.exports = {
  authenticateToken,
  authorizeRoles,
  checkMenuAccess
};
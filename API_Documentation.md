# API Documentation
## Backend Tes - RBAC User

Base URL: `http://localhost:3000/api`

## Authentication

The API uses JWT (JSON Web Tokens) for authentication. Include the token in the Authorization header:

```
Authorization: Bearer <your_jwt_token>
```

## Endpoints Overview

### Authentication Endpoints
- [POST /auth/login](#post-authlogin) - User login
- [POST /auth/login-with-role](#post-authlogin-with-role) - Login with role selection
- [POST /auth/refresh](#post-authrefresh) - Refresh access token
- [POST /auth/logout](#post-authlogout) - User logout
- [GET /auth/me](#get-authme) - Get current user info

### User Management Endpoints
- [GET /users](#get-users) - Get all users (Admin only)
- [GET /users/:id](#get-usersid) - Get user by ID
- [POST /users](#post-users) - Create new user (Admin only)
- [PUT /users/:id](#put-usersid) - Update user (Admin only)
- [PUT /users/:id/password](#put-usersidpassword) - Change password
- [DELETE /users/:id](#delete-usersid) - Delete user (Admin only)

### Role Management Endpoints
- [GET /roles](#get-roles) - Get all roles (Admin only)
- [GET /roles/:id](#get-rolesid) - Get role by ID (Admin only)
- [POST /roles](#post-roles) - Create new role (Admin only)
- [PUT /roles/:id](#put-rolesid) - Update role (Admin only)
- [DELETE /roles/:id](#delete-rolesid) - Delete role (Admin only)
- [GET /roles/:id/menus](#get-rolesidmenus) - Get role menu access (Admin only)

### Menu Management Endpoints
- [GET /menus](#get-menus) - Get all menus (Admin only)
- [GET /menus/flat](#get-menusflat) - Get flat menu list (Admin only)
- [GET /menus/user-access](#get-menususer-access) - Get user accessible menus
- [GET /menus/:id](#get-menusid) - Get menu by ID (Admin only)
- [POST /menus](#post-menus) - Create new menu (Admin only)
- [PUT /menus/:id](#put-menusid) - Update menu (Admin only)
- [DELETE /menus/:id](#delete-menusid) - Delete menu (Admin only)
- [POST /menus/reorder](#post-menusreorder) - Reorder menus (Admin only)

---

## Authentication Endpoints

### POST /auth/login

User login with username and password.

**Request Body:**
```json
{
  "username": "string",
  "password": "string"
}
```

**Responses:**

**200 (Single Role):**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "user": {
      "id": 1,
      "username": "admin",
      "email": "admin@dataintegrasiinovasi.net",
      "fullName": "System Administrator",
      "role": "admin"
    },
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": "24h",
    "tokenType": "Bearer",
    "requiresRoleSelection": false
  }
}
```

**200 (Multiple Roles):**
```json
{
  "success": true,
  "message": "Multiple roles found",
  "data": {
    "user": {
      "id": 1,
      "username": "admin",
      "email": "admin@dataintegrasiinovasi.net",
      "fullName": "System Administrator"
    },
    "roles": [
      {
        "id": 1,
        "name": "admin"
      },
      {
        "id": 2,
        "name": "manager"
      }
    ],
    "requiresRoleSelection": true
  }
}
```

**401 (Invalid Credentials):**
```json
{
  "success": false,
  "message": "Invalid username or password"
}
```

---

### POST /auth/login-with-role

Login with selected role for users with multiple roles.

**Request Body:**
```json
{
  "username": "string",
  "password": "string",
  "selectedRoleId": "number"
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "user": {
      "id": 1,
      "username": "admin",
      "email": "admin@dataintegrasiinovasi.net",
      "fullName": "System Administrator",
      "role": "admin"
    },
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": "24h",
    "tokenType": "Bearer"
  }
}
```

---

### POST /auth/refresh

Refresh access token using refresh token.

**Request Body:**
```json
{
  "refreshToken": "string"
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Token refreshed successfully",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": "24h",
    "tokenType": "Bearer",
    "user": {
      "id": 1,
      "username": "admin",
      "email": "admin@dataintegrasiinovasi.net",
      "fullName": "System Administrator",
      "role": "admin"
    }
  }
}
```

---

### POST /auth/logout

Logout user and invalidate tokens.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Response (200):**
```json
{
  "success": true,
  "message": "Logout successful"
}
```

---

### GET /auth/me

Get current authenticated user information.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Response (200):**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "username": "admin",
    "email": "admin@dataintegrasiinovasi.net",
    "fullName": "System Administrator",
    "roles": ["admin"],
    "roleIds": [1],
    "createdAt": "2025-01-01T00:00:00.000Z"
  }
}
```

---

## User Management Endpoints

### GET /users

Get all users with pagination and search.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Query Parameters:**
- `page` (number): Page number (default: 1)
- `limit` (number): Items per page (default: 10)
- `search` (string): Search term for username, email, or full name

**Response (200):**
```json
{
  "success": true,
  "data": {
    "users": [
      {
        "id": 1,
        "username": "admin",
        "email": "admin@dataintegrasiinovasi.net",
        "fullName": "System Administrator",
        "isActive": true,
        "roles": ["admin"],
        "roleIds": [1],
        "createdAt": "2025-01-01T00:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "total": 1,
      "pages": 1
    }
  }
}
```

---

### GET /users/:id

Get user by ID.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Response (200):**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "username": "admin",
    "email": "admin@dataintegrasiinovasi.net",
    "fullName": "System Administrator",
    "isActive": true,
    "roles": ["admin"],
    "roleIds": [1],
    "createdAt": "2025-01-01T00:00:00.000Z"
  }
}
```

---

### POST /users

Create new user.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Request Body:**
```json
{
  "username": "johndoe",
  "email": "john.doe@company.com",
  "password": "SecurePass123!",
  "fullName": "John Doe",
  "roleIds": [2, 3]
}
```

**Response (201):**
```json
{
  "success": true,
  "message": "User created successfully",
  "data": {
    "id": 2
  }
}
```

---

### PUT /users/:id

Update user information.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Request Body:**
```json
{
  "email": "john.doe.updated@company.com",
  "fullName": "John Doe Updated",
  "isActive": true,
  "roleIds": [2, 3, 4]
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "User updated successfully"
}
```

---

### PUT /users/:id/password

Change user password.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Request Body:**
```json
{
  "currentPassword": "OldPassword123!",
  "newPassword": "NewSecurePass456!"
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Password changed successfully"
}
```

---

### DELETE /users/:id

Delete user.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Response (200):**
```json
{
  "success": true,
  "message": "User deleted successfully"
}
```

---

## Role Management Endpoints

### GET /roles

Get all roles.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Response (200):**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "admin",
      "description": "System Administrator with full access",
      "isActive": true,
      "userCount": 1,
      "createdAt": "2025-01-01T00:00:00.000Z"
    },
    {
      "id": 2,
      "name": "manager",
      "description": "Manager with management access",
      "isActive": true,
      "userCount": 0,
      "createdAt": "2025-01-01T00:00:00.000Z"
    }
  ]
}
```

---

### GET /roles/:id

Get role by ID with menu access details.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Response (200):**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "name": "admin",
    "description": "System Administrator with full access",
    "isActive": true,
    "menuAccess": [
      {
        "id": 1,
        "name": "Dashboard",
        "path": "/dashboard",
        "icon": "dashboard",
        "parentId": null,
        "canView": true,
        "canCreate": true,
        "canEdit": true,
        "canDelete": true
      }
    ],
    "createdAt": "2025-01-01T00:00:00.000Z"
  }
}
```

---

### POST /roles

Create new role.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Request Body:**
```json
{
  "name": "supervisor",
  "description": "Supervisor with limited management access",
  "menuAccess": [
    {
      "menuId": 1,
      "canView": true,
      "canCreate": true,
      "canEdit": true,
      "canDelete": false
    }
  ]
}
```

**Response (201):**
```json
{
  "success": true,
  "message": "Role created successfully",
  "data": {
    "id": 5
  }
}
```

---

### PUT /roles/:id

Update role information.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Request Body:**
```json
{
  "name": "senior_supervisor",
  "description": "Senior Supervisor with extended access",
  "isActive": true,
  "menuAccess": [
    {
      "menuId": 1,
      "canView": true,
      "canCreate": true,
      "canEdit": true,
      "canDelete": true
    }
  ]
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Role updated successfully"
}
```

---

### DELETE /roles/:id

Delete role.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Response (200):**
```json
{
  "success": true,
  "message": "Role deleted successfully"
}
```

---

## Menu Management Endpoints

### GET /menus

Get all menus in hierarchical structure.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Response (200):**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "Dashboard",
      "path": "/dashboard",
      "icon": "dashboard",
      "parentId": null,
      "sortOrder": 0,
      "isActive": true,
      "childrenCount": 2,
      "createdAt": "2025-01-01T00:00:00.000Z",
      "children": [
        {
          "id": 2,
          "name": "Analytics",
          "path": "/dashboard/analytics",
          "icon": "analytics",
          "parentId": 1,
          "sortOrder": 0,
          "isActive": true,
          "childrenCount": 0,
          "createdAt": "2025-01-01T00:00:00.000Z",
          "children": []
        }
      ]
    }
  ]
}
```

---

### GET /menus/user-access

Get menus accessible by current user.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Response (200):**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "Dashboard",
      "path": "/dashboard",
      "icon": "dashboard",
      "parentId": null,
      "sortOrder": 0,
      "children": [
        {
          "id": 2,
          "name": "Analytics",
          "path": "/dashboard/analytics",
          "icon": "analytics",
          "parentId": 1,
          "sortOrder": 0,
          "children": []
        }
      ]
    }
  ]
}
```

---

### POST /menus

Create new menu.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Request Body:**
```json
{
  "name": "Reports",
  "path": "/reports",
  "icon": "assessment",
  "parentId": 1,
  "sortOrder": 1
}
```

**Response (201):**
```json
{
  "success": true,
  "message": "Menu created successfully",
  "data": {
    "id": 3
  }
}
```

---

### PUT /menus/:id

Update menu.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Request Body:**
```json
{
  "name": "Advanced Reports",
  "path": "/reports/advanced",
  "icon": "trending_up",
  "sortOrder": 2,
  "isActive": true
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Menu updated successfully"
}
```

---

### DELETE /menus/:id

Delete menu.

**Headers:**
```
Authorization: Bearer <access_token>
```

**Response (200):**
```json
{
  "success": true,
  "message": "Menu deleted successfully"
}
```

---

## Error Response Format

All error responses follow this format:

```json
{
  "success": false,
  "message": "Error description",
  "errors": [
    "Specific error details"
  ]
}
```

**Common HTTP Status Codes:**
- `200`: Success
- `201`: Created
- `400`: Bad Request
- `401`: Unauthorized
- `403`: Forbidden
- `404`: Not Found
- `409`: Conflict
- `429`: Too Many Requests
- `500`: Internal Server Error

## Rate Limiting

The API implements rate limiting:
- **Window**: 15 minutes
- **Max requests**: 100 per window per IP

When rate limit is exceeded:
```json
{
  "success": false,
  "message": "Too many requests from this IP, please try again later."
}
```

## Testing the API

### Default Admin Credentials
- **Username**: `admin`
- **Password**: `Admin123!`
- **Email**: `admin@dataintegrasiinovasi.net`

### Sample Test Flow

1. **Login**:
```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "Admin123!"}'
```

2. **Get User Menus**:
```bash
curl -X GET http://localhost:3000/api/menus/user-access \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

3. **Create New Role**:
```bash
curl -X POST http://localhost:3000/api/roles \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "tester",
    "description": "Test role",
    "menuAccess": []
  }'
```

This API documentation covers all the endpoints required for the frontend team to integrate with the backend system.
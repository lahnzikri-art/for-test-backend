# Backend Developer Test - RBAC Login
## Quick Start

### Prerequisites
- Node.js (v16 or higher) / currently use v22.18.0
- PostgreSQL v17
- Git

### Installation

1. **Clone**
```bash
git clone <your-repo-url>
cd backend-developer-test
```

2. **Install dependencies**
```bash
npm install
```

3. **Environment Setup**
```bash
cp .env.example .env
```

Edit `.env` file with your database credentials:
```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=backend_test
DB_USER=your_db_user
DB_PASSWORD=your_db_password
JWT_SECRET=your-super-secret-jwt-key
```

4. **Database Setup**
```bash
# Create PostgreSQL database
createdb backend_test

# Run migrations
npm run migrate
```

5. **Start the server**
```bash
# Development mode
npm run dev

# Production mode
npm start
```
## Default Credentials

**Default Admin Account:**
- Username: `admin`
- Password: `Admin123!`
- Email: `admin@dataintegrasiinovasi.net`

## API Documentation

Complete API documentation is available in [API_Documentation.md](API_Documentation.md)

### Default Roles
- **admin**: Full system access
- **manager**: Management-level access
- **employee**: Basic employee access
- **hr**: Human resources access

## Testing the API

### Sample Login Flow

1. **Login as Admin:**
```bash
curl -X POST http://localhost:3000/api/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{
    "username": "admin",
    "password": "Admin123!"
  }'
```

2. **Get User Menus:**
```bash
curl -X GET http://localhost:3000/api/menus/user-access \\
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

3. **Create New Role:**
```bash
curl -X POST http://localhost:3000/api/roles \\
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "supervisor",
    "description": "Supervisor role",
    "menuAccess": []
  }'
```

## Middleware

- **JWT Authentication**: token-based authentication
- **Password Hashing**: bcrypt with salt rounds

## Development Scripts

```bash
npm start          # Start production server
npm run dev        # Start development server with nodemon
npm run migrate    # Run database migrations
```

## Postman and Mockup

-- **postman_collection.json**: import it for faster test API
-- **For Simulation/wireframe**: for test login including single(admin) role and multi-role (as dims)
 ```bash
curl -X GET http://localhost:3000/login \\
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```
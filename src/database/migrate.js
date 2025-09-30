const { pool } = require('./connection');
require('dotenv').config();

const createTables = async () => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Users table
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(50) UNIQUE NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        full_name VARCHAR(100) NOT NULL,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Roles table
    await client.query(`
      CREATE TABLE IF NOT EXISTS roles (
        id SERIAL PRIMARY KEY,
        name VARCHAR(50) UNIQUE NOT NULL,
        description TEXT,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Menus table 
    await client.query(`
      CREATE TABLE IF NOT EXISTS menus (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        path VARCHAR(255),
        icon VARCHAR(50),
        parent_id INTEGER REFERENCES menus(id) ON DELETE CASCADE,
        sort_order INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // User roles
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_roles (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        role_id INTEGER REFERENCES roles(id) ON DELETE CASCADE,
        assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, role_id)
      )
    `);

    // Role menus
    await client.query(`
      CREATE TABLE IF NOT EXISTS role_menus (
        id SERIAL PRIMARY KEY,
        role_id INTEGER REFERENCES roles(id) ON DELETE CASCADE,
        menu_id INTEGER REFERENCES menus(id) ON DELETE CASCADE,
        can_view BOOLEAN DEFAULT false,
        can_create BOOLEAN DEFAULT false,
        can_edit BOOLEAN DEFAULT false,
        can_delete BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(role_id, menu_id)
      )
    `);

    // Login sessions table
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        token_hash VARCHAR(255) NOT NULL,
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        is_active BOOLEAN DEFAULT true
      )
    `);

    // index
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
      CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON user_roles(user_id);
      CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON user_roles(role_id);
      CREATE INDEX IF NOT EXISTS idx_role_menus_role_id ON role_menus(role_id);
      CREATE INDEX IF NOT EXISTS idx_menus_parent_id ON menus(parent_id);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(token_hash);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
    `);

    // seed roles
    await client.query(`
      INSERT INTO roles (name, description) VALUES
      ('admin', 'System Administrator with full access'),
      ('manager', 'Manager with management access'),
      ('employee', 'Regular employee with basic access'),
      ('hr', 'Human Resources with HR access')
      ON CONFLICT (name) DO NOTHING
    `);

    // seed default admin user (pass: Admin123!)
    const bcrypt = require('bcryptjs');
    const saltRounds = 12;
    const hashedPassword = await bcrypt.hash('Admin123!', saltRounds);

    await client.query(`
      INSERT INTO users (username, email, password_hash, full_name)
      VALUES ('admin', 'admin@dataintegrasiinovasi.net', $1, 'System Administrator')
      ON CONFLICT (username) DO NOTHING
    `, [hashedPassword]);

    // Set sssign admin role to admin user
    await client.query(`
      INSERT INTO user_roles (user_id, role_id)
      SELECT u.id, r.id FROM users u, roles r
      WHERE u.username = 'admin' AND r.name = 'admin'
      ON CONFLICT (user_id, role_id) DO NOTHING
    `);

    await client.query('COMMIT');

    console.log('Database tables created successfully');
    console.log('Default data inserted');
    console.log('Default admin user: admin / Admin123!');

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Migration failed:', error);
    throw error;
  } finally {
    client.release();
  }
};

const dropTables = async () => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Drop tables in reverse order due to foreign key constraints
    await client.query('DROP TABLE IF EXISTS user_sessions CASCADE');
    await client.query('DROP TABLE IF EXISTS role_menus CASCADE');
    await client.query('DROP TABLE IF EXISTS user_roles CASCADE');
    await client.query('DROP TABLE IF EXISTS menus CASCADE');
    await client.query('DROP TABLE IF EXISTS roles CASCADE');
    await client.query('DROP TABLE IF EXISTS users CASCADE');

    await client.query('COMMIT');
    console.log('Database tables dropped successfully');

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Drop tables failed:', error);
    throw error;
  } finally {
    client.release();
  }
};

// Run migration based on command line arguments
const runMigration = async () => {
  const action = process.argv[2];

  try {
    if (action === 'drop') {
      await dropTables();
    } else {
      await createTables();
    }
  } catch (error) {
    console.error('Migration error:', error);
    process.exit(1);
  }
};

if (require.main === module) {
  runMigration();
}

module.exports = {
  createTables,
  dropTables
};
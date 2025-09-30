const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT || 5432,
  max: 20, // max db connections
  idleTimeoutMillis: 30000, 
  connectionTimeoutMillis: 2000,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

// Test db connection
const connectDB = async () => {
  try {
    const client = await pool.connect();
    console.log('Connected to PostgreSQL database');

    // Test query
    const result = await client.query('SELECT NOW()');
    console.log('Database time:', result.rows[0].now);

    client.release();
    return pool;
  } catch (error) {
    console.error('Database connection error:', error.message);
    throw error;
  }
};

// errors handler for db conn
pool.on('error', (err) => {
  console.error('Unexpected database error:', err);
  process.exit(-1);
});

process.on('SIGINT', () => {
  console.log('Closing database connection...');
  pool.end(() => {
    console.log('Database connection closed');
    process.exit(0);
  });
});

module.exports = {
  pool,
  connectDB
};
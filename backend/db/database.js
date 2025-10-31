const sqlite3 = require('sqlite3').verbose();
const { Pool } = require('pg'); 
const path = require('path');
const fs = require('fs');

class Database {
  constructor() {
    // Default to PostgreSQL with provided connection URL (using external URL with full hostname)
    const dbUrl = process.env.DATABASE_URL || 'postgresql://branch_intl_db_akh0_user:XE9ZWmDZsMFOx23C1MRzZjvQjc7VaTnN@dpg-d42gii8dl3ps73cdsebg-a.oregon-postgres.render.com/branch_intl_db_akh0';
    
    // Check if DATABASE_URL is set or if we have a PostgreSQL URL, use PostgreSQL
    if (dbUrl && dbUrl.includes('postgresql://')) {
      this.type = 'postgres';
      this.dbUrl = dbUrl;
    } else {
      this.type = process.env.DB_TYPE || 'sqlite';
      this.dbUrl = null;
    }
    this.connection = null;
    this.init();
  }

  init() {
    if (this.type === 'postgres') { 
      this.initPostgreSQL();
    } else {
      this.initSQLite();
    }
  }

  initPostgreSQL() {
    // Use connection URL if available, otherwise use individual env vars
    const config = this.dbUrl 
      ? {
          connectionString: this.dbUrl,
          ssl: { rejectUnauthorized: false }
        }
      : {
          host: process.env.DB_HOST,
          port: process.env.DB_PORT,
          database: process.env.DB_NAME,
          user: process.env.DB_USER,
          password: process.env.DB_PASSWORD,
          ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
        };

    this.connection = new Pool(config);

    // Test connection and create tables
    this.connection.query('SELECT NOW()')
      .then(() => {
        console.log('PostgreSQL connected successfully');
        this.createTables();
      })
      .catch((err) => {
        console.error('Error connecting to PostgreSQL:', err.message);
        if (err.code === 'ENOTFOUND') {
          console.error('\n⚠️  DNS Resolution Error: Cannot resolve hostname');
          console.error('The hostname in your connection URL may be incomplete.');
          console.error('If this is a Render database, the hostname should include the full domain,');
          console.error('e.g., dpg-xxxxx-a.oregon-postgres.render.com');
          console.error('\nCurrent connection URL:', this.dbUrl ? this.dbUrl.replace(/:[^:@]*@/, ':****@') : 'not set');
          console.error('\nPlease verify your DATABASE_URL environment variable or connection string.');
        } else {
          console.error('Full error:', err.stack);
        }
      });
  }

  initSQLite() {
    let dbPath;
    if (process.env.NODE_ENV === 'production') {
      const dbDir = '/var/data';
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
      dbPath = path.join(dbDir, 'cs_messaging.db');
      console.log(`Production mode: Using database at ${dbPath}`);
    } else {
      dbPath = path.join(__dirname, 'cs_messaging.db');
      console.log(`Development mode: Using database at ${dbPath}`);
    }

    this.connection = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.error('Error opening SQLite database:', err);
      } else {
        console.log('SQLite connected successfully');
        this.createTables();
      }
    });
  }

  createTables() {
    if (this.type === 'postgres') { 
      this.createPostgreSQLTables();
    } else {
      this.createSQLiteTables();
    }
  }

  createPostgreSQLTables() { 
    // Create tables first
    const tables = [
      `CREATE TABLE IF NOT EXISTS customers (
        user_id INTEGER PRIMARY KEY,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS agents (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        is_online BOOLEAN DEFAULT false,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY,
        customer_id INTEGER NOT NULL,
        message_body TEXT NOT NULL,
        timestamp TIMESTAMPTZ NOT NULL,
        is_from_customer BOOLEAN NOT NULL DEFAULT true,
        agent_id INTEGER,
        current_agent_id INTEGER,
        urgency_level TEXT DEFAULT 'normal' CHECK (urgency_level IN ('normal','high')),
        status TEXT DEFAULT 'pending' CHECK (status IN ('pending','assigned','responded')),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        FOREIGN KEY (customer_id) REFERENCES customers(user_id),
        FOREIGN KEY (agent_id) REFERENCES agents(id),
        FOREIGN KEY (current_agent_id) REFERENCES agents(id)
      )`
    ];

    // Create indexes after tables
    const indexes = [
      'CREATE INDEX IF NOT EXISTS idx_messages_customer_id ON messages(customer_id)',
      'CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp)',
      'CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status)',
      'CREATE INDEX IF NOT EXISTS idx_messages_current_agent ON messages(current_agent_id)',
      'CREATE INDEX IF NOT EXISTS idx_messages_urgency ON messages(urgency_level)',
      'CREATE INDEX IF NOT EXISTS idx_agents_online ON agents(is_online)'
    ];

    // Execute tables first, then indexes
    Promise.all(tables.map(table => 
      this.connection.query(table)
        .catch(err => {
          if (!err.message.includes('already exists')) {
            console.error('Error creating table:', err.message);
          }
        })
    ))
    .then(() => {
      // After tables are created, create indexes
      return Promise.all(indexes.map(index => 
        this.connection.query(index)
          .catch(err => {
            if (!err.message.includes('already exists') && !err.message.includes('does not exist')) {
              console.error('Error creating index:', err.message);
            }
          })
      ));
    })
    .then(() => {
      console.log('PostgreSQL tables and indexes created successfully');
    })
    .catch(err => {
      console.error('Error creating PostgreSQL tables:', err);
    });
  }

  createSQLiteTables() {
    const schema = `
      CREATE TABLE IF NOT EXISTS customers (
        user_id INTEGER PRIMARY KEY,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS agents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        is_online BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL,
        message_body TEXT NOT NULL,
        timestamp DATETIME NOT NULL,
        is_from_customer BOOLEAN NOT NULL DEFAULT 1,
        agent_id INTEGER,
        current_agent_id INTEGER,
        urgency_level TEXT DEFAULT 'normal' CHECK (urgency_level IN ('normal','high')),
        status TEXT DEFAULT 'pending' CHECK (status IN ('pending','assigned','responded')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(user_id),
        FOREIGN KEY (agent_id) REFERENCES agents(id),
        FOREIGN KEY (current_agent_id) REFERENCES agents(id)
      );
      CREATE INDEX IF NOT EXISTS idx_messages_customer_id ON messages(customer_id);
      CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp);
      CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status);
      CREATE INDEX IF NOT EXISTS idx_messages_current_agent ON messages(current_agent_id);
      CREATE INDEX IF NOT EXISTS idx_messages_urgency ON messages(urgency_level);
      CREATE INDEX IF NOT EXISTS idx_agents_online ON agents(is_online);
    `;
    this.connection.exec(schema, (err) => {
      if (err) {
        console.error('Error creating SQLite tables:', err);
      } else {
        console.log('SQLite tables created successfully');
      }
    });
  }

  query(sql, params = []) {
    if (this.type === 'postgres') {
      let i = 0;
      const pgSql = sql.replace(/\?/g, () => `$${++i}`);
      return this.connection.query(pgSql, params).then(res => res.rows);
    } else {
      return new Promise((resolve, reject) => {
        this.connection.all(sql, params, (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        });
      });
    }
  }

  get(sql, params = []) {
    if (this.type === 'postgres') {
      let i = 0;
      const pgSql = sql.replace(/\?/g, () => `$${++i}`); 
      return this.connection.query(pgSql, params).then(res => res.rows[0]);
    } else {
      return new Promise((resolve, reject) => {
        this.connection.get(sql, params, (err, row) => {
          if (err) reject(err);
          else resolve(row);
        });
      });
    }
  }

  run(sql, params = []) {
    if (this.type === 'postgres') {
      let i = 0;
      let pgSql = sql.replace(/\?/g, () => `$${++i}`); 
      
      const isInsert = pgSql.trim().toUpperCase().startsWith('INSERT');
      const hasReturning = pgSql.includes('RETURNING');
      const hasOnConflict = pgSql.includes('ON CONFLICT');
      const isCustomersInsert = pgSql.includes('INTO customers');

      // Only add RETURNING if it's an INSERT without RETURNING and without ON CONFLICT DO NOTHING
      if (isInsert && !hasReturning && !hasOnConflict) {
        if (isCustomersInsert) {
          pgSql += ' RETURNING user_id'; 
        } else {
          pgSql += ' RETURNING id';
        }
      }
      
      return this.connection.query(pgSql, params)
        .then(res => {
          let lastID = null;
          if (res.rows[0]) {
            lastID = res.rows[0].id; 
            if (isCustomersInsert) {
              lastID = res.rows[0].user_id;
            }
          }
          return {
            lastID: lastID,
            changes: res.rowCount,
          };
        });
    } else {
      // SQLite code (unchanged)
      return new Promise((resolve, reject) => {
        this.connection.run(sql, params, function(err) {
          if (err) reject(err);
          else resolve({ lastID: this.lastID, changes: this.changes });
        });
      });
    }
  }

  close() {
    if (this.connection) {
      if (this.type === 'postgres') {
        this.connection.end();
      } else {
        this.connection.close();
      }
    }
  }
}
module.exports = new Database();
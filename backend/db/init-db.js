const db = require('./database');
const fs = require('fs');
const path = require('path');

async function initDatabase() {
    try {
        // Wait for database connection to be ready and table creation to complete
        await new Promise((resolve) => setTimeout(resolve, 3000));
        
        // Create tables using the database module's createTables method
        // The tables are already created automatically when the database module initializes
        // This script is mainly for explicit initialization if needed
        
        console.log(`Database initialized successfully! Type: ${db.type}`);
        
        // Test connection
        const result = db.type === 'postgres' 
            ? await db.query('SELECT NOW() as now')
            : await db.query('SELECT datetime("now") as now');
        
        console.log('Database connection test successful:', result[0]);
        
        // Verify tables exist
        if (db.type === 'postgres') {
            const tables = await db.query(`
                SELECT table_name 
                FROM information_schema.tables 
                WHERE table_schema = 'public' 
                AND table_type = 'BASE TABLE'
                ORDER BY table_name
            `);
            console.log('\nTables in database:', tables.map(t => t.table_name).join(', '));
        }
        
    } catch (error) {
        console.error('Error initializing database:', error);
        process.exit(1);
    } finally {
        // Wait a bit more before closing to ensure all async operations complete
        await new Promise((resolve) => setTimeout(resolve, 1000));
        // Close connection
        db.close();
        process.exit(0);
    }
}

initDatabase();
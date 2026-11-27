/**
 * Supabase Connection Test
 * This creates a simple test endpoint to verify Supabase is reachable
 * Run this in browser console or access via /test-supabase.html
 */

(function () {
    'use strict';

    async function testSupabaseConnection() {
        console.log('🔍 Testing Supabase connection...');

        // Check if modules are loaded
        const checks = {
            'supabase library (@supabase/supabase-js)': typeof window.supabase !== 'undefined',
            'NaoSupabaseClient module': typeof window.NaoSupabaseClient !== 'undefined',
            'NaoSupabaseDataAccess module': typeof window.NaoSupabaseDataAccess !== 'undefined',
            'NaoSupabaseSync module': typeof window.NaoSupabaseSync !== 'undefined',
            'localStorage available': typeof localStorage !== 'undefined'
        };

        console.table(checks);

        // Test connection
        if (window.NaoSupabaseClient) {
            try {
                console.log('📡 Attempting to connect to Supabase...');
                
                // Try to query accounts (should trigger connection)
                const response = await window.NaoSupabaseClient.queryAccounts({});
                
                if (response) {
                    console.log('✅ Supabase connection SUCCESS!');
                    console.log('📊 Found', response.length, 'accounts in database');
                    
                    if (response.length > 0) {
                        console.log('Sample account:', response[0]);
                    }
                    
                    return { success: true, accounts: response };
                } else {
                    console.warn('⚠️ Query returned no data');
                    return { success: false, error: 'No data returned' };
                }
            } catch (error) {
                console.error('❌ Supabase connection FAILED!');
                console.error('Error:', error.message);
                console.error('Full error:', error);
                return { success: false, error: error.message };
            }
        } else {
            console.error('❌ NaoSupabaseClient not loaded!');
            console.log('Check if supabase-client.js is loaded in index.html');
            return { success: false, error: 'Client module not loaded' };
        }
    }

    // Export for manual testing
    window.testSupabaseConnection = testSupabaseConnection;

    // Auto-test on page load (if this script is included)
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(() => {
                console.log('🚀 Auto-running Supabase connection test...');
                testSupabaseConnection();
            }, 1000);
        });
    } else {
        // Page already loaded
        setTimeout(() => {
            console.log('🚀 Auto-running Supabase connection test...');
            testSupabaseConnection();
        }, 1000);
    }

})();

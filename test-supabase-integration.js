// Quick test to check if Supabase integration is working
// Run this in the browser console

console.log('=== SUPABASE INTEGRATION TEST ===');

// Check 1: Is Supabase library loaded?
console.log('1. Supabase library loaded:', !!window.supabase);

// Check 2: Is Supabase client initialized?
console.log('2. Supabase client:', !!window.NaoSupabaseClient);

// Check 3: Is data access layer loaded?
console.log('3. Data access layer:', !!window.NaoSupabaseDataAccess);

// Check 4: Is sync hook loaded?
console.log('4. Sync hook:', !!window.NaoSupabaseSync);

// Check 5: Check localStorage for paper trading data
const paperState = localStorage.getItem('nao_paper_trading_v1');
console.log('5. Paper trading data in localStorage:', !!paperState);
if (paperState) {
    const state = JSON.parse(paperState);
    console.log('   - Accounts:', Object.keys(state.accounts || {}));
    console.log('   - Full state:', state);
}

// Check 6: Try to query Supabase directly
if (window.NaoSupabaseClient) {
    window.NaoSupabaseClient.queryAccounts().then(accounts => {
        console.log('6. Supabase accounts:', accounts);
    }).catch(err => {
        console.error('6. Supabase query failed:', err.message);
    });
} else {
    console.log('6. Cannot test Supabase - client not loaded');
}

// Check 7: Check if localStorage.setItem is patched
console.log('7. localStorage.setItem is patched:', localStorage.setItem.toString().includes('SupabaseSync') ? 'YES' : 'NO');

console.log('=== END TEST ===');

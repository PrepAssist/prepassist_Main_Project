const { execSync } = require('child_process');
try {
  console.log('Checking firebase-tools...');
  const version = execSync('npx -y firebase-tools --version', { encoding: 'utf8', stdio: 'pipe' });
  console.log('Firebase tools version:', version.trim());
  
  console.log('\nDeploying functions...');
  const result = execSync('npx -y firebase-tools deploy --only functions', { 
    encoding: 'utf8', 
    stdio: 'inherit',
    timeout: 300000 
  });
} catch (err) {
  console.error('Deploy error:', err.message);
  if (err.stderr) console.error('STDERR:', err.stderr);
  if (err.stdout) console.log('STDOUT:', err.stdout);
  process.exit(1);
}

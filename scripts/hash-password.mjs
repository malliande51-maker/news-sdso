import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
const rl=createInterface({input:process.stdin,output:process.stderr});
const email=(await rl.question('Administrator email: ')).trim().toLowerCase();
console.error('Use a unique password of at least 16 characters. Input is visible; run locally in private.');
const pw=await rl.question('Password: ');rl.close();
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||pw.length<16) throw Error('Invalid email/password');
const salt=randomBytes(16).toString('hex');const hash=pbkdf2Sync(pw,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex');
console.log("INSERT INTO users(email,password_hash,role_id) VALUES('"+email.replaceAll("'","''")+"','pbkdf2$100000$"+salt+"$"+hash+"',1);");

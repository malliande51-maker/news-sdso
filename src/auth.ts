import {type Env,one,iso} from './core.ts';
export type User={id:number;email:string;role:string;password_hash?:string}
const bytes=(s:string)=>Uint8Array.from(s.match(/.{2}/g)||[],x=>parseInt(x,16));
const hex=(v:ArrayBuffer|Uint8Array)=>[...new Uint8Array(v)].map(x=>x.toString(16).padStart(2,'0')).join('');
const hash=async(s:string)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
export async function checkPassword(pw:string,stored:string){
 try {const [method,iterations,salt,expected]=stored.split('$');if(method!=='pbkdf2'||iterations!=='100000'||salt.length!==32||expected.length!==64)return false;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveBits']);
 const value=hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes(salt),iterations:100000,hash:'SHA-256'},key,256));
 let diff=0;for(let i=0;i<value.length;i++)diff|=value.charCodeAt(i)^expected.charCodeAt(i);return diff===0}catch{return false}
}
export async function currentUser(req:Request,env:Env){const token=req.headers.get('Cookie')?.match(/(?:^|;\s*)sdso_session=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token)return null;return one<User>(env.DB,'SELECT u.id,u.email,r.name role FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1',await hash(token),Date.now())}
export async function login(env:Env,email:string,password:string){const u=await one<User>(env.DB,'SELECT u.id,u.email,u.password_hash,r.name role FROM users u JOIN roles r ON r.id=u.role_id WHERE u.email=? AND u.active=1',email);const valid=await checkPassword(password,u?.password_hash||'pbkdf2$100000$00000000000000000000000000000000$'+'0'.repeat(64));if(!u||!valid)return null;const token=hex(crypto.getRandomValues(new Uint8Array(32)));await env.DB.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await hash(token),u.id,Date.now()+8*3600000).run();return token}
export const cookie=(token:string,req:Request,maxAge=28800)=>'sdso_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(new URL(req.url).protocol==='https:'?'; Secure':'');
export async function logout(req:Request,env:Env){const token=req.headers.get('Cookie')?.match(/(?:^|;\s*)sdso_session=([a-f0-9]{64})/)?.[1];if(token)await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await hash(token)).run()}
export function sameOrigin(req:Request){return req.headers.get('Origin')===new URL(req.url).origin}
export async function rate(env:Env,req:Request,scope:string,max:number,window:number){const key=await hash(scope+':'+(req.headers.get('CF-Connecting-IP')||'local'));const now=Date.now();const row=await env.DB.prepare('INSERT INTO rate_limits(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<? THEN 1 ELSE count+1 END,expires=CASE WHEN expires<? THEN excluded.expires ELSE expires END RETURNING count').bind(key,now+window,now,now).first<{count:number}>();return (row?.count??max+1)<=max}
export async function audit(env:Env,user:User,action:string,detail:string){await env.DB.prepare('INSERT INTO audit_logs(user_id,action,detail,created_at) VALUES(?,?,?,?)').bind(user.id,action,detail.slice(0,500),iso()).run()}

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import argon2 from "argon2";
import { AuthenticationError } from "./supabase-auth.js";
const COOKIE_NAME="slimani_owner_session",IDLE_TIMEOUT_MS=8*60*60*1000,ABSOLUTE_TIMEOUT_MS=7*24*60*60*1000;
function readCookie(req){const h=req.headers.cookie;if(typeof h!=="string")return null;for(const p of h.split(";")){const i=p.indexOf("=");if(i>=0&&p.slice(0,i).trim()===COOKIE_NAME)return p.slice(i+1).trim();}return null;}
function seal(payload,key){const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,iv),data=Buffer.concat([cipher.update(JSON.stringify(payload),"utf8"),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]).toString("base64url");}
function unseal(value,key){try{if(typeof value!=="string"||value.length>16384)return null;const raw=Buffer.from(value,"base64url");if(raw.length<29)return null;const d=createDecipheriv("aes-256-gcm",key,raw.subarray(0,12));d.setAuthTag(raw.subarray(12,28));const p=JSON.parse(Buffer.concat([d.update(raw.subarray(28)),d.final()]).toString("utf8"));return p&&typeof p==="object"?p:null;}catch{return null;}}
const bearer=token=>({headers:{authorization:`Bearer ${token}`}});
export function createOwnerAuth({supabaseAuth,ownerEmail,passwordHash,sessionSecret,secureCookies=process.env.NODE_ENV==="production",now=()=>Date.now()}){
 if(!supabaseAuth||typeof supabaseAuth.signIn!=="function")throw new Error("OWNER_AUTH_SUPABASE_ADAPTER_REQUIRED");
 if(typeof ownerEmail!=="string"||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail))throw new Error("OWNER_EMAIL_CONFIGURATION_REQUIRED");
 if(typeof passwordHash!=="string"||!passwordHash.startsWith("$argon2id$"))throw new Error("OWNER_PASSWORD_HASH_MUST_BE_ARGON2ID");
 if(typeof sessionSecret!=="string"||Buffer.byteLength(sessionSecret)<32)throw new Error("OWNER_SESSION_SECRET_MUST_BE_AT_LEAST_32_BYTES");
 const key=createHash("sha256").update(sessionSecret).digest();
 const setCookie=(res,p)=>res.setHeader("set-cookie",`${COOKIE_NAME}=${seal(p,key)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${secureCookies?"; Secure":""}`);
 const clearCookie=res=>res.setHeader("set-cookie",`${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureCookies?"; Secure":""}`);
 async function verify(p){const id=await supabaseAuth.authenticate(bearer(p.accessToken));if(id.id!==p.userId)throw new AuthenticationError(401,"INVALID_OR_EXPIRED_SESSION");return id;}
 return Object.freeze({
  async login({password},res){
   if(typeof password!=="string"||password.length<1||password.length>128)throw new AuthenticationError(401,"INVALID_CREDENTIALS");
   let ok=false;try{ok=await argon2.verify(passwordHash,password,{type:argon2.argon2id});}catch{throw new AuthenticationError(503,"OWNER_AUTH_CONFIGURATION_INVALID");}
   if(!ok)throw new AuthenticationError(401,"INVALID_CREDENTIALS");
   let r;
   try { r=await supabaseAuth.signIn({email:ownerEmail,password}); }
   catch(error) {
    if(error?.statusCode===400||error?.statusCode===401)throw new AuthenticationError(401,"INVALID_CREDENTIALS");
    throw error;
   }
   if(!r.accessToken||!r.refreshToken||!r.user?.id||
      (r.user.email&&r.user.email.toLowerCase()!==ownerEmail.toLowerCase()))throw new AuthenticationError(503,"OWNER_AUTH_UPSTREAM_SESSION_INCOMPLETE");
   const t=now(),p={userId:r.user.id,email:r.user.email||ownerEmail,accessToken:r.accessToken,refreshToken:r.refreshToken,accessExpiresAt:r.expiresAt||t+(r.expiresIn||3600)*1000,createdAt:t,lastActivityAt:t};
   setCookie(res,p);return Object.freeze({id:p.userId,email:p.email});
  },
  async authenticate(req,res){
   const p=unseal(readCookie(req),key),t=now();
   if(!p||typeof p.userId!=="string"||typeof p.accessToken!=="string"||typeof p.refreshToken!=="string"||!Number.isFinite(p.createdAt)||!Number.isFinite(p.lastActivityAt)||t-p.lastActivityAt>IDLE_TIMEOUT_MS||t-p.createdAt>ABSOLUTE_TIMEOUT_MS){clearCookie(res);throw new AuthenticationError(401,"AUTHENTICATION_REQUIRED");}
   if(!Number.isFinite(p.accessExpiresAt)||p.accessExpiresAt<=t+60000){
    if(typeof supabaseAuth.refreshSession!=="function"){clearCookie(res);throw new AuthenticationError(503,"SESSION_REFRESH_UNAVAILABLE");}
    let r;
    try { r=await supabaseAuth.refreshSession(p.refreshToken); }
    catch(error) { if(error?.statusCode===401){clearCookie(res);throw new AuthenticationError(401,"INVALID_OR_EXPIRED_SESSION");} throw error; }
    if(!r?.accessToken||!r?.refreshToken){clearCookie(res);throw new AuthenticationError(401,"INVALID_OR_EXPIRED_SESSION");}
    p.accessToken=r.accessToken;p.refreshToken=r.refreshToken;p.accessExpiresAt=r.expiresAt||t+(r.expiresIn||3600)*1000;
   }
   let id;
   try { id=await verify(p); }
   catch(error) { if(error?.statusCode===401)clearCookie(res); throw error; }
   p.lastActivityAt=t;setCookie(res,p);return Object.freeze({id:id.id,email:p.email,accessToken:p.accessToken});
  },
  async logout(req,res){const p=unseal(readCookie(req),key);clearCookie(res);if(p?.accessToken&&typeof supabaseAuth.signOut==="function")await supabaseAuth.signOut(p.accessToken);return Object.freeze({signedOut:true});},
  clearCookie
 });
}

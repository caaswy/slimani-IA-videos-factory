import test from "node:test";
import assert from "node:assert/strict";
import argon2 from "argon2";
import { createOwnerAuth } from "../src/auth/owner-auth.js";
import { AuthenticationError } from "../src/auth/supabase-auth.js";
const userId="7c8e8d1a-0f42-4b2a-8e31-10a6a5a9f321",password="correct horse battery staple",secret="test-session-secret-that-is-longer-than-thirty-two-bytes";
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;}});
const cookie=res=>res.headers["set-cookie"].split(";")[0];
async function fixture(){const hash=await argon2.hash(password,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1});const calls={login:0,refresh:0,logout:0};let time=1800000000000;
 const supabaseAuth={async signIn({email,password:p}){calls.login++;assert.equal(email,"owner@example.com");assert.equal(p,password);return {accessToken:"access-one",refreshToken:"refresh-one",expiresIn:3600,user:{id:userId,email}};},
 async refreshSession(t){calls.refresh++;assert.equal(t,"refresh-one");return {accessToken:"access-two",refreshToken:"refresh-two",expiresIn:3600};},
 async authenticate(req){const token=req.headers.authorization.slice(7);if(!["access-one","access-two"].includes(token))throw new AuthenticationError(401,"INVALID");return {id:userId,accessToken:token};},
 async signOut(t){calls.logout++;assert.equal(t,"access-one");}};
 return {auth:createOwnerAuth({supabaseAuth,ownerEmail:"owner@example.com",passwordHash:hash,sessionSecret:secret,now:()=>time}),calls,setTime:v=>time=v};}
test("owner login checks Argon2id and issues an encrypted HttpOnly cookie",async()=>{const f=await fixture(),r=response(),u=await f.auth.login({password},r);assert.equal(u.id,userId);assert.equal(f.calls.login,1);assert.match(r.headers["set-cookie"],/HttpOnly/);assert.match(r.headers["set-cookie"],/SameSite=Strict/);assert.equal(r.headers["set-cookie"].includes("access-one"),false);});
test("wrong owner password is rejected before Supabase sign-in",async()=>{const f=await fixture(),r=response();await assert.rejects(f.auth.login({password:"wrong password"},r),e=>e.code==="INVALID_CREDENTIALS");assert.equal(f.calls.login,0);});
test("owner session validates and refreshes its idle cookie",async()=>{const f=await fixture(),r=response();await f.auth.login({password},r);const next=response(),u=await f.auth.authenticate({headers:{cookie:cookie(r)}},next);assert.equal(u.id,userId);assert.equal(u.accessToken,"access-one");assert.match(next.headers["set-cookie"],/HttpOnly/);});
test("expired Supabase access token is refreshed inside the API",async()=>{const f=await fixture(),r=response();await f.auth.login({password},r);f.setTime(1800003600000);const next=response(),u=await f.auth.authenticate({headers:{cookie:cookie(r)}},next);assert.equal(u.accessToken,"access-two");assert.equal(f.calls.refresh,1);assert.equal(next.headers["set-cookie"].includes("access-two"),false);});
test("tampered session cookies are rejected and cleared",async()=>{const f=await fixture(),r=response();await f.auth.login({password},r);const next=response(),value=cookie(r),bad=value.slice(0,10)+(value[10]==="A"?"B":"A")+value.slice(11);await assert.rejects(f.auth.authenticate({headers:{cookie:bad}},next),e=>e.statusCode===401);assert.match(next.headers["set-cookie"],/Max-Age=0/);});
test("sessions expire after eight idle hours",async()=>{const f=await fixture(),r=response();await f.auth.login({password},r);f.setTime(1800000000000+8*60*60*1000+1);const next=response();await assert.rejects(f.auth.authenticate({headers:{cookie:cookie(r)}},next),e=>e.code==="AUTHENTICATION_REQUIRED");assert.match(next.headers["set-cookie"],/Max-Age=0/);});
test("sign-out clears the cookie and requests global session revocation",async()=>{const f=await fixture(),r=response();await f.auth.login({password},r);const next=response(),out=await f.auth.logout({headers:{cookie:cookie(r)}},next);assert.equal(out.signedOut,true);assert.equal(f.calls.logout,1);assert.match(next.headers["set-cookie"],/Max-Age=0/);});
test("owner auth refuses bcrypt hashes and weak session secrets",async()=>{const a={signIn:async()=>({})};assert.throws(()=>createOwnerAuth({supabaseAuth:a,ownerEmail:"owner@example.com",passwordHash:"$2b$bcrypt",sessionSecret:secret}),/ARGON2ID/);assert.throws(()=>createOwnerAuth({supabaseAuth:a,ownerEmail:"owner@example.com",passwordHash:"$argon2id$hash",sessionSecret:"short"}),/32_BYTES/);});

test("Supabase password rejection is presented as invalid owner credentials",async()=>{
 const hash=await argon2.hash(password,{type:argon2.argon2id});
 const adapter={async signIn(){throw new AuthenticationError(400,"SIGN_IN_REJECTED");}};
 const auth=createOwnerAuth({supabaseAuth:adapter,ownerEmail:"owner@example.com",passwordHash:hash,sessionSecret:secret});
 await assert.rejects(auth.login({password},response()),e=>e.statusCode===401&&e.code==="INVALID_CREDENTIALS");
});

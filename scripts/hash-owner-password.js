import argon2 from "argon2";
let password="";for await(const chunk of process.stdin)password+=chunk;password=password.replace(/[\r\n]+$/,"");
if(password.length<12||password.length>128){process.stderr.write("Password must be between 12 and 128 characters.\n");process.exitCode=1;}
else process.stdout.write(await argon2.hash(password,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1})+"\n");

// Read-only preflight. Never prints configuration values or credentials.
export function checkRecConfig(env:Readonly<Record<string,string|undefined>>){
 const checks:Record<string,boolean>={};
 let origin:URL|undefined;try{origin=new URL(env.APP_ORIGIN||'')}catch{}
 checks.httpsOrigin=!!origin&&origin.protocol==='https:'&&origin.origin===env.APP_ORIGIN&&!origin.username&&!origin.password;
 checks.databaseConfigured=!!env.DATABASE_URL;
 checks.mfaKey=/^[a-fA-F0-9]{64}$/.test(env.MFA_ENCRYPTION_KEY_HEX||'');
 checks.rateKey=/^[a-fA-F0-9]{64}$/.test(env.LOGIN_RATE_KEY_HEX||'');
 checks.distinctKeys=checks.mfaKey&&checks.rateKey&&env.MFA_ENCRYPTION_KEY_HEX!.toLowerCase()!==env.LOGIN_RATE_KEY_HEX!.toLowerCase();
 checks.demoSeedDisabled=env.ALLOW_DEMO_SEED!=='true';
 checks.publisherCollectionDisabled=env.ENABLE_PUBLISHER_COLLECTION!=='true';
 checks.pilotLoginDisabled=env.ENABLE_PILOT_LOGIN!=='true';
 return {checks,configurationReady:Object.values(checks).every(Boolean),productionAuthorized:false,operationalAdmissionVerified:false};
}
if(import.meta.main){const result=checkRecConfig(process.env);console.log(JSON.stringify(result));if(!result.configurationReady)process.exitCode=1}

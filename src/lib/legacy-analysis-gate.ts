export function legacyAnalysisAllowed(env:Readonly<Record<string,string|undefined>>=process.env){
 return env.NODE_ENV==='development'&&env.ENABLE_LEGACY_ANALYSIS_DEMO==='true';
}

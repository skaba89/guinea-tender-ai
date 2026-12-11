/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {storeVaultFile,loadVaultFile} from './vault-file-storage';
test('vault persists encrypted bytes and rejects overwrite and foreign scope',async()=>{
 const root=await mkdtemp(join(tmpdir(),'vault-test-')),key=randomBytes(32),bytes=Buffer.from('synthetic document');
 try{await storeVaultFile(root,'A','D',bytes,key);expect(await loadVaultFile(root,'A','D',key)).toEqual(bytes);await expect(storeVaultFile(root,'A','D',Buffer.from('overwrite'),key)).rejects.toThrow();await expect(loadVaultFile(root,'B','D',key)).rejects.toThrow();await expect(loadVaultFile(root,'A','D',randomBytes(32))).rejects.toThrow();expect(await loadVaultFile(root,'A','D',key)).toEqual(bytes)}finally{await rm(root,{recursive:true,force:true})}
});

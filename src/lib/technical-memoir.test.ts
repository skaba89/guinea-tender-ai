/// <reference types="bun-types" />
import {expect,test} from 'bun:test';
import {compileTechnicalMemoir,exportTechnicalMemoir,reviseTechnicalMemoir,validateTechnicalMemoir} from './technical-memoir';

const approved='Référence approuvée : réhabilitation du pont de Kaloum, marché 2019-044.';

test('approved citation is reproduced exactly',()=>{
 const memoir=compileTechnicalMemoir(
  [{id:'R1',title:'Méthodologie',kind:'methodology',contentIds:['E1','E1']}],
  [{id:'E1',text:approved,approved:true},{id:'E2',text:'Texte non approuvé à ignorer.',approved:false}],
 );
 expect(memoir.sections[0].citations).toEqual([{id:'E1',text:approved}]);
 expect(memoir.sections[0].body).toBe(approved);
 expect(memoir.sections[0].status).toBe('cited');
 expect(memoir.sections[0].unverifiedClaims).toEqual([]);
 expect(memoir.requiresHumanReview).toBe(true);
 expect(memoir.submissionAuthorized).toBe(false);
 expect(JSON.stringify(memoir)).not.toContain('Texte non approuvé');
 const second='Méthode approuvée : contrôle géotechnique indépendant.';
 const joined=compileTechnicalMemoir(
  [{id:'R1',title:'Méthodologie',kind:'methodology',contentIds:['A','B']}],
  [{id:'A',text:approved,approved:true},{id:'B',text:second,approved:true}],
 );
 expect(joined.sections[0].body).toBe(`${approved}\n\n${second}`);
 expect(joined.sections[0].citations.map(citation=>citation.text)).toEqual([approved,second]);
});

test('missing citation does not invent a reference, certification or experience',()=>{
 const secret="Certification ISO 9001 délivrée en 2018 et 15 ans d'expérience sur les marchés publics.";
 const unreferenced='Référence approuvée non demandée : chantier de Kankan, 2020.';
 const cited='Effectif approuvé : une équipe de topographes déclarée au dossier 2021-18.';
 const memoir=compileTechnicalMemoir(
  [
   {id:'GAP',title:'Moyens humains',kind:'human_means',contentIds:['SECRET','ABSENT']},
   {id:'PART',title:'Moyens matériels',kind:'material_means',contentIds:['OK','SECRET']},
  ],
  [
   {id:'SECRET',text:secret,approved:false},
   {id:'OTHER',text:unreferenced,approved:true},
   {id:'OK',text:cited,approved:true},
  ],
 );
 const gap=memoir.sections[0],part=memoir.sections[1];
 expect(gap.status).toBe('needs_review');
 expect(gap.citations).toEqual([]);
 expect(gap.body.startsWith('Affirmation non vérifiée')).toBe(true);
 expect(gap.body).not.toContain(cited);
 expect(gap.unverifiedClaims.length).toBeGreaterThan(0);
 expect(part.citations).toEqual([{id:'OK',text:cited}]);
 expect(part.body).toBe(cited);
 expect(part.status).toBe('needs_review');
 expect(part.unverifiedClaims.join(' ')).toContain('SECRET');
 const packed=JSON.stringify(exportTechnicalMemoir(memoir));
 expect(packed).not.toContain(secret);
 expect(packed).not.toContain(unreferenced);
 expect(packed).not.toContain('ISO');
 expect(packed).not.toContain('Kankan');
 expect(packed).not.toContain('15 ans');
 expect(memoir.submissionAuthorized).toBe(false);
});

test('manual edit that diverges from the citation is marked unverified',()=>{
 const memoir=compileTechnicalMemoir(
  [{id:'R1',title:'Méthodologie',kind:'methodology',contentIds:['E1']}],
  [{id:'E1',text:approved,approved:true}],
 );
 const addition="L'entreprise détient la certification ISO 9001 et justifie 15 ans d'expérience.";
 const revised=reviseTechnicalMemoir(memoir,'R1',{version:2,previousVersion:1,editedBody:`${approved} ${addition}`,editorId:'editor-1'});
 expect(revised.version).toBe(2);
 expect(revised.sections[0].editorId).toBe('editor-1');
 expect(revised.sections[0].citations).toEqual([{id:'E1',text:approved}]);
 expect(revised.sections[0].status).toBe('needs_review');
 expect(revised.sections[0].unverifiedClaims.some(claim=>claim.includes('ISO 9001')&&claim.includes("15 ans d'expérience"))).toBe(true);
 expect(revised.sections[0].unverifiedClaims.some(claim=>claim.includes('pont de Kaloum'))).toBe(false);
 expect(revised.validated).toBe(false);
 expect(revised.requiresHumanReview).toBe(true);
 expect(revised.submissionAuthorized).toBe(false);
 const again=reviseTechnicalMemoir(revised,'R1',{version:3,previousVersion:2,editedBody:'Seconde phrase inventée sur une certification inexistante.',editorId:'editor-1'});
 expect(again.version).toBe(3);
 expect(again.sections[0].citations[0].text).toBe(approved);
 expect(again.sections[0].unverifiedClaims.some(claim=>claim.includes('Seconde phrase inventée'))).toBe(true);
 expect(()=>reviseTechnicalMemoir(memoir,'R1',{version:3,previousVersion:1,editedBody:'x',editorId:'editor-1'})).toThrow();
});

test('validation without reviewer fails',()=>{
 const memoir=compileTechnicalMemoir(
  [{id:'R1',title:'Méthodologie',kind:'methodology',contentIds:['E1']}],
  [{id:'E1',text:approved,approved:true}],
 );
 expect(()=>validateTechnicalMemoir(memoir,{reviewerId:'',acceptUnverifiedSectionIds:[]})).toThrow(/Reviewer required/);
 expect(()=>validateTechnicalMemoir(memoir,{reviewerId:'   ',acceptUnverifiedSectionIds:[]})).toThrow(/Reviewer required/);
 expect(memoir.validated).toBe(false);
 expect(memoir.requiresHumanReview).toBe(true);
 expect(memoir.submissionAuthorized).toBe(false);
});

test('external submission stays unauthorized',()=>{
 const cited=compileTechnicalMemoir(
  [{id:'R1',title:'Méthodologie',kind:'methodology',contentIds:['E1']}],
  [{id:'E1',text:approved,approved:true}],
 );
 const validated=validateTechnicalMemoir(cited,{reviewerId:'reviewer-7',acceptUnverifiedSectionIds:[]});
 expect(validated.validated).toBe(true);
 expect(validated.requiresHumanReview).toBe(false);
 expect(validated.submissionAuthorized).toBe(false);
 expect(exportTechnicalMemoir(validated).submissionAuthorized).toBe(false);
 expect(exportTechnicalMemoir(validated).validation.submissionAuthorized).toBe(false);
 const gap=compileTechnicalMemoir([{id:'R1',title:'Planning',kind:'schedule',contentIds:['ABSENT']}],[]);
 expect(()=>validateTechnicalMemoir(gap,{reviewerId:'reviewer-7',acceptUnverifiedSectionIds:[]})).toThrow(/explicit acceptance/);
 const accepted=validateTechnicalMemoir(gap,{reviewerId:'reviewer-7',acceptUnverifiedSectionIds:['R1']});
 expect(accepted.validated).toBe(true);
 expect(accepted.submissionAuthorized).toBe(false);
 expect(accepted.sections[0].unverifiedClaims.length).toBeGreaterThan(0);
 const payload=exportTechnicalMemoir(accepted);
 expect(payload.submissionAuthorized).toBe(false);
 expect(payload.validation.submissionAuthorized).toBe(false);
 expect(payload.sections[0].unverified).toBe(true);
 expect(payload.sections[0].citations).toEqual([]);
 expect(JSON.stringify(payload)).not.toContain('ISO');
 const revised=reviseTechnicalMemoir(cited,'R1',{version:2,previousVersion:1,editedBody:'Capacité inventée sans citation approuvée.',editorId:'editor-1'});
 expect(()=>validateTechnicalMemoir(revised,{reviewerId:'reviewer-7',acceptUnverifiedSectionIds:[]})).toThrow(/explicit acceptance/);
 const acceptedEdit=validateTechnicalMemoir(revised,{reviewerId:'reviewer-7',acceptUnverifiedSectionIds:['R1']});
 expect(acceptedEdit.submissionAuthorized).toBe(false);
 expect(acceptedEdit.sections[0].citations[0].text).toBe(approved);
 expect(exportTechnicalMemoir(acceptedEdit).submissionAuthorized).toBe(false);
});

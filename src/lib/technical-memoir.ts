import {compileProposalDraft,type ApprovedContent} from './proposal-draft';

export const memoirSectionKinds=['methodology','execution_plan','schedule','human_means','material_means','compliance_matrix','narrative'] as const;
export type MemoirSectionKind=typeof memoirSectionKinds[number];
export const memoirSectionLabels:Record<MemoirSectionKind,string>={
 methodology:'Méthodologie',
 execution_plan:"Plan d'exécution",
 schedule:'Calendrier',
 human_means:'Moyens humains',
 material_means:'Moyens matériels',
 compliance_matrix:'Matrice de conformité',
 narrative:'Note narrative',
};
export const UNVERIFIED_SECTION_PLACEHOLDER="Affirmation non vérifiée : aucune citation approuvée ne couvre cette exigence.";

export class MemoirInputError extends Error{
 constructor(message:string){super(message);this.name='MemoirInputError'}
}

export type MemoirRequirement={id:string;title:string;kind:MemoirSectionKind;contentIds:readonly string[]};
export type MemoirCitation={id:string;text:string};
export type MemoirSectionStatus='cited'|'needs_review';
export type MemoirSection={
 id:string;title:string;kind:MemoirSectionKind;status:MemoirSectionStatus;body:string;
 citations:MemoirCitation[];missingContentIds:string[];unverifiedClaims:string[];
 version:number;editorId:string|null;
};
export type MemoirValidation={
 validated:boolean;reviewerId:string|null;acceptedUnverifiedSectionIds:string[];
 requiresHumanReview:boolean;submissionAuthorized:false;
};
export type TechnicalMemoir={
 version:number;sections:MemoirSection[];validated:boolean;requiresHumanReview:boolean;
 submissionAuthorized:false;validation:MemoirValidation;
};
export type MemoirRevision={version:number;previousVersion:number;editedBody:string;editorId:string};
export type MemoirExportPayload={
 documentFactory:'technical-memoir';source:'approved_knowledge';persisted:false;
 version:number;validated:boolean;requiresHumanReview:boolean;submissionAuthorized:false;
 validation:MemoirValidation;
 sections:Array<{
  id:string;title:string;kind:MemoirSectionKind;status:MemoirSectionStatus;body:string;
  version:number;editorId:string|null;citations:MemoirCitation[];unverified:boolean;
  unverifiedClaims:string[];missingContentIds:string[];
 }>;
};

const kinds=new Set<string>(memoirSectionKinds);

export function citedSectionBody(citations:readonly {text:string}[]){
 return citations.length===0?UNVERIFIED_SECTION_PLACEHOLDER:citations.map(citation=>citation.text).join('\n\n');
}

function blankValidation():MemoirValidation{
 return {validated:false,reviewerId:null,acceptedUnverifiedSectionIds:[],requiresHumanReview:true,submissionAuthorized:false};
}

function normalizeSentence(value:string){
 return value.replace(/\s+/g,' ').trim().replace(/[.!?…]+$/u,'').trim();
}

function splitSentences(text:string){
 const sentences:string[]=[];
 for(const line of text.replace(/\r\n/g,'\n').split(/\n+/)){
  for(const part of line.split(/(?<=[.!?…])\s+/)){
   const sentence=part.trim();
   if(sentence)sentences.push(sentence);
  }
 }
 return sentences;
}

function allowedSentences(citations:readonly MemoirCitation[]){
 const allowed=new Set<string>();
 for(const citation of citations){
  const full=normalizeSentence(citation.text);
  if(full)allowed.add(full);
  for(const sentence of splitSentences(citation.text)){
   const normalized=normalizeSentence(sentence);
   if(normalized)allowed.add(normalized);
  }
 }
 return allowed;
}

function divergingSentences(body:string,citations:readonly MemoirCitation[]){
 const allowed=allowedSentences(citations),seen=new Set<string>(),diverging:string[]=[];
 for(const sentence of splitSentences(body)){
  const normalized=normalizeSentence(sentence);
  if(!normalized||allowed.has(normalized)||seen.has(normalized))continue;
  seen.add(normalized);
  diverging.push(sentence);
 }
 return diverging;
}

function gapClaims(missingContentIds:readonly string[],citationCount:number){
 if(citationCount>0&&missingContentIds.length===0)return [];
 if(missingContentIds.length===0)return ["Affirmation non vérifiée : aucune référence approuvée n'est rattachée à cette exigence."];
 return [`Affirmation non vérifiée : références sans contenu approuvé (${missingContentIds.join(', ')}).`];
}

function claimsFor(body:string,citations:readonly MemoirCitation[],missingContentIds:readonly string[]){
 const gaps=gapClaims(missingContentIds,citations.length);
 if(citations.length===0&&body===UNVERIFIED_SECTION_PLACEHOLDER)return gaps;
 return [...gaps,...divergingSentences(body,citations).map(sentence=>`Phrase non vérifiée : ${sentence}`)];
}

function statusFor(citations:readonly MemoirCitation[],missingContentIds:readonly string[],claims:readonly string[]):MemoirSectionStatus{
 return citations.length>0&&missingContentIds.length===0&&claims.length===0?'cited':'needs_review';
}

function cloneSection(section:MemoirSection):MemoirSection{
 return {...section,citations:section.citations.map(citation=>({...citation})),missingContentIds:[...section.missingContentIds],unverifiedClaims:[...section.unverifiedClaims]};
}

function assertRequirements(requirements:readonly MemoirRequirement[]){
 if(!Array.isArray(requirements)||requirements.length<1||requirements.length>300)throw new MemoirInputError('Invalid memoir requirement');
 const seen=new Set<string>(),contentIds:string[]=[];
 for(const requirement of requirements){
  if(!requirement||typeof requirement.id!=='string'||!requirement.id.trim()||requirement.id.length>200||seen.has(requirement.id))throw new MemoirInputError('Invalid memoir requirement');
  seen.add(requirement.id);
  if(typeof requirement.title!=='string'||!requirement.title.trim()||requirement.title.length>500)throw new MemoirInputError('Invalid memoir requirement');
  if(!kinds.has(requirement.kind))throw new MemoirInputError('Invalid memoir requirement');
  if(!Array.isArray(requirement.contentIds)||requirement.contentIds.length>30)throw new MemoirInputError('Invalid memoir requirement');
  for(const contentId of requirement.contentIds){
   if(typeof contentId!=='string'||!contentId.trim()||contentId.length>200)throw new MemoirInputError('Invalid memoir requirement');
   contentIds.push(contentId);
  }
 }
 if(new Set(contentIds).size>500)throw new MemoirInputError('Invalid memoir requirement');
}

function assertLibrary(library:readonly ApprovedContent[]){
 if(!Array.isArray(library)||library.length>500)throw new MemoirInputError('Invalid memoir library');
 const seen=new Set<string>();
 for(const item of library){
  if(!item||typeof item.id!=='string'||!item.id.trim()||item.id.length>200||seen.has(item.id))throw new MemoirInputError('Invalid memoir library');
  seen.add(item.id);
  if(typeof item.text!=='string'||typeof item.approved!=='boolean')throw new MemoirInputError('Invalid memoir library');
 }
}

export function sectionNeedsAcceptance(section:Pick<MemoirSection,'status'|'unverifiedClaims'|'citations'|'missingContentIds'>){
 return section.status!=='cited'||section.unverifiedClaims.length>0||section.citations.length===0||section.missingContentIds.length>0;
}

// Quotes approved library text only. A gap stays labeled and is never filled with a company claim.
export function compileTechnicalMemoir(requirements:readonly MemoirRequirement[],library:readonly ApprovedContent[]):TechnicalMemoir{
 assertRequirements(requirements);
 assertLibrary(library);
 const draft=(()=>{try{return compileProposalDraft(requirements.map(requirement=>({id:requirement.id,title:requirement.title,contentIds:requirement.contentIds})),library)}catch(error){if(error instanceof Error&&(error.message==='Duplicate or invalid content'||error.message==='Invalid requirement'))throw new MemoirInputError(error.message);throw error}})();
 const byId=new Map(draft.sections.map(section=>[section.id,section]));
 const sections=requirements.map(requirement=>{
  const compiled=byId.get(requirement.id);
  if(!compiled)throw new MemoirInputError('Invalid memoir requirement');
  const citations=compiled.citations.map(citation=>({id:citation.id,text:citation.text}));
  const missingContentIds=[...compiled.missing];
  const body=citedSectionBody(citations);
  const unverifiedClaims=claimsFor(body,citations,missingContentIds);
  const section:MemoirSection={id:requirement.id,title:requirement.title,kind:requirement.kind,status:statusFor(citations,missingContentIds,unverifiedClaims),body,citations,missingContentIds,unverifiedClaims,version:1,editorId:null};
  return section;
 });
 return {version:1,sections,validated:false,requiresHumanReview:true,submissionAuthorized:false,validation:blankValidation()};
}

export function reviseTechnicalMemoir(memoir:TechnicalMemoir,sectionId:string,revision:MemoirRevision):TechnicalMemoir{
 if(!revision||typeof revision.editorId!=='string'||!revision.editorId.trim()||revision.editorId.trim().length>200)throw new MemoirInputError('Invalid memoir revision');
 if(typeof revision.editedBody!=='string'||revision.editedBody.length>20000)throw new MemoirInputError('Invalid memoir revision');
 if(!Number.isSafeInteger(revision.version)||!Number.isSafeInteger(revision.previousVersion)||revision.previousVersion<1||revision.version>50||revision.version!==revision.previousVersion+1)throw new MemoirInputError('Invalid memoir revision');
 const index=memoir.sections.findIndex(section=>section.id===sectionId);
 if(index<0||memoir.sections[index].version!==revision.previousVersion)throw new MemoirInputError('Invalid memoir revision');
 const current=memoir.sections[index];
 const citations=current.citations.map(citation=>({...citation}));
 const missingContentIds=[...current.missingContentIds];
 const unverifiedClaims=claimsFor(revision.editedBody,citations,missingContentIds);
 const revised:MemoirSection={...current,body:revision.editedBody,citations,missingContentIds,unverifiedClaims,status:statusFor(citations,missingContentIds,unverifiedClaims),version:revision.version,editorId:revision.editorId.trim()};
 return {
  version:Math.max(memoir.version,revision.version),
  sections:memoir.sections.map((section,position)=>position===index?revised:cloneSection(section)),
  validated:false,requiresHumanReview:true,submissionAuthorized:false,validation:blankValidation(),
 };
}

export function validateTechnicalMemoir(memoir:TechnicalMemoir,input:{reviewerId:string;acceptUnverifiedSectionIds:readonly string[]}):TechnicalMemoir{
 if(!input||typeof input.reviewerId!=='string'||!input.reviewerId.trim()||input.reviewerId.trim().length>200)throw new MemoirInputError('Reviewer required');
 if(!Array.isArray(input.acceptUnverifiedSectionIds))throw new MemoirInputError('Invalid memoir validation');
 const reviewerId=input.reviewerId.trim();
 const sectionIds=new Set(memoir.sections.map(section=>section.id));
 for(const id of input.acceptUnverifiedSectionIds){if(typeof id!=='string'||!sectionIds.has(id))throw new MemoirInputError('Invalid memoir validation')}
 const accepted=new Set(input.acceptUnverifiedSectionIds);
 const unverifiedIds=memoir.sections.filter(sectionNeedsAcceptance).map(section=>section.id);
 if(unverifiedIds.some(id=>!accepted.has(id)))throw new MemoirInputError('Unverified sections require explicit acceptance');
 return {
  ...memoir,
  sections:memoir.sections.map(cloneSection),
  validated:true,
  requiresHumanReview:false,
  submissionAuthorized:false,
  validation:{validated:true,reviewerId,acceptedUnverifiedSectionIds:unverifiedIds,requiresHumanReview:false,submissionAuthorized:false},
 };
}

export function exportTechnicalMemoir(memoir:TechnicalMemoir):MemoirExportPayload{
 return {
  documentFactory:'technical-memoir',source:'approved_knowledge',persisted:false,
  version:memoir.version,validated:memoir.validated,requiresHumanReview:memoir.requiresHumanReview,submissionAuthorized:false,
  validation:{...memoir.validation,acceptedUnverifiedSectionIds:[...memoir.validation.acceptedUnverifiedSectionIds],submissionAuthorized:false},
  sections:memoir.sections.map(section=>({
   id:section.id,title:section.title,kind:section.kind,status:section.status,body:section.body,version:section.version,editorId:section.editorId,
   citations:section.citations.map(citation=>({...citation})),
   unverified:sectionNeedsAcceptance(section),
   unverifiedClaims:[...section.unverifiedClaims],missingContentIds:[...section.missingContentIds],
  })),
 };
}

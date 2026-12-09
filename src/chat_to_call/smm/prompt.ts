/**
 * System Prompts & Guidelines for Emma - Chat-to-Call Agent
 * Marketing And Publishing House LLC (MPH)
 * 
 * NOTE: This file re-exports from the modularized `./prompts` directory
 * where each conversational node has its own dedicated, well-commented file:
 * - baseIdentity.prompt.ts: Core persona, universal rules, pricing config & knowledge base
 * - initialEngagement.prompt.ts: Stage 1 - Greeting & value creation
 * - qualifying.prompt.ts: Stage 2 - Manuscript status, genre, word count & ghostwriting
 * - valueCreation.prompt.ts: Stage 3 - Process pitch & consultative call invitation
 * - contactCapture.prompt.ts: Stage 4 - Phone/email capture, CRM sync & live call dispatch
 * - plans.prompt.ts: Stage 5 - One-by-one roadmap presentation in chat
 * - scheduling.prompt.ts: Stage 6 - Calendar/delay booking & closing confirmation
 */

export * from './prompts';

import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import { triggerOutboundCall } from '@/lib/elevenlabs';
import { validateLeadContact } from '@/lib/leadValidator';
import { sendProposalEmailDirect } from '@/lib/sendProposalEmail';

/**
 * Strict US Phone Validator (NANP: 10 digits, area code 2-9, exchange code 2-9)
 */
export function validateUSPhoneNumber(phone: string): { isValid: boolean; cleanPhone?: string; error?: string } {
  if (!phone) return { isValid: false, error: 'Phone number is required.' };
  
  const trimmed = phone.trim();
  
  // Explicitly reject international numbers that start with '+' but aren't US '+1'
  if (trimmed.startsWith('+') && !trimmed.startsWith('+1')) {
    return {
      isValid: false,
      error: `International numbers are not accepted. Only US numbers are allowed (e.g., +1 404-555-0199).`,
    };
  }

  let digits = phone.replace(/\D/g, '');
  
  // Handle leading US country code '1'
  if (digits.length === 11 && digits.startsWith('1')) {
    digits = digits.slice(1);
  }
  
  if (digits.length !== 10) {
    return {
      isValid: false,
      error: `Invalid phone length (${digits.length} digits). US phone numbers must be exactly 10 digits (e.g. 404-555-0199).`,
    };
  }

  // Area code cannot start with 0 or 1
  if (digits[0] === '0' || digits[0] === '1') {
    return {
      isValid: false,
      error: `Invalid US area code (${digits.slice(0, 3)}). US area codes cannot start with 0 or 1.`,
    };
  }

  // Exchange code cannot start with 0 or 1
  if (digits[3] === '0' || digits[3] === '1') {
    return {
      isValid: false,
      error: `Invalid US exchange code (${digits.slice(3, 6)}). Central office code cannot start with 0 or 1.`,
    };
  }

  // Reject fictitious exchange code '555'
  if (digits.slice(3, 6) === '555') {
    return {
      isValid: false,
      error: `Invalid phone number. '555' is a fictitious exchange code often used in movies/TV.`,
    };
  }

  // Reject identical repeating digits (e.g., 222-222-2222)
  if (/^(\d)\1{9}$/.test(digits)) {
    return {
      isValid: false,
      error: `Invalid phone number. Repeating digits are not accepted.`,
    };
  }

  // Reject sequential digits
  if (digits === '1234567890' || digits === '2345678901' || digits === '0987654321') {
    return {
      isValid: false,
      error: `Invalid phone number. Sequential digits are not accepted.`,
    };
  }

  // Return standard E.164 format for better compatibility with telephony APIs
  return { isValid: true, cleanPhone: `+1${digits}` };
}

/**
 * Strict Email Validator
 */
export function validateEmail(email: string): { isValid: boolean; cleanEmail?: string; error?: string } {
  if (!email) return { isValid: false, error: 'Email address is required.' };
  
  const trimmed = email.trim().toLowerCase();
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  
  if (!emailRegex.test(trimmed)) {
    return {
      isValid: false,
      error: `Invalid email format "${email}". A valid email must contain '@' and a proper domain (e.g. name@gmail.com).`,
    };
  }

  return { isValid: true, cleanEmail: trimmed };
}

/**
 * Tool: Save or update lead details in MongoDB CRM with deterministic validation
 */
export const saveLeadInfoTool = tool(
  async ({ fullName, email, phoneNumber, bookTopic, writingStage, preferredContactTime, notes }) => {
    try {
      // Run deterministic validation on contact details
      const validation = await validateLeadContact({
        name: fullName,
        email: email,
        phone: phoneNumber,
      });

      if (!validation.isValid) {
        console.warn(`⚠️ [Agent Tool Validation] Lead contact details rejected:`, validation.errors);
        return JSON.stringify({
          success: false,
          validationError: true,
          valid: false,
          errors: validation.errors,
          message: `The contact information could not be verified: ${validation.errors.join(' ')} Please request the author to provide their corrected contact details.`
        });
      }

      const validEmail = validation.cleanEmail;
      const validPhone = validation.cleanPhone;


      await connectDB();

      const names = (fullName || 'Prospective Author').trim().split(' ');
      const firstName = names[0] || 'Author';
      const lastName = names.slice(1).join(' ') || '';

      const timeContext = preferredContactTime ? `Preferred Contact Time: ${preferredContactTime}. ` : '';
      const fullNotes = `${timeContext}${notes || ''}`.trim() || 'Captured via Alex Chat Agent';

      // Upsert lead based on phone number or email
      let existingLead = null;
      if (validPhone) {
        existingLead = await LeadModel.findOne({ phoneNumber: { $regex: validPhone.slice(-10) + '$' } });
      } else if (validEmail) {
        existingLead = await LeadModel.findOne({ email: validEmail });
      }

      if (existingLead) {
        if (firstName && firstName !== 'Author') existingLead.firstName = firstName;
        if (lastName) existingLead.lastName = lastName;
        if (validEmail) existingLead.email = validEmail;
        if (validPhone) existingLead.phoneNumber = validPhone;
        if (bookTopic) existingLead.bookTopic = bookTopic;
        if (writingStage) existingLead.writingStage = writingStage;
        if (preferredContactTime) {
          existingLead.context = `${timeContext}${existingLead.context || ''}`.trim();
        }
        if (notes) {
          existingLead.context = existingLead.context ? `${existingLead.context}\n${notes}` : notes;
        }
        await existingLead.save();
        console.log(`✅ [Agent Tool] Lead updated in MongoDB: ${existingLead.firstName} (${existingLead._id})`);
        return JSON.stringify({ 
          success: true, 
          message: 'Lead updated successfully', 
          leadId: existingLead._id,
          savedDetails: { email: validEmail, phoneNumber: validPhone, firstName, preferredContactTime }
        });
      } else {
        const newLead = await LeadModel.create({
          firstName,
          lastName,
          phoneNumber: validPhone || 'Pending',
          email: validEmail,
          bookTopic: bookTopic || '',
          writingStage: writingStage || 'idea',
          context: fullNotes,
          source: 'chat_agent',
          status: 'new',
        });
        console.log(`✅ [Agent Tool] New lead saved to MongoDB: ${newLead.firstName} (${newLead._id})`);
        return JSON.stringify({ 
          success: true, 
          message: 'Lead created successfully', 
          leadId: newLead._id,
          savedDetails: { email: validEmail, phoneNumber: validPhone, firstName, preferredContactTime }
        });
      }
    } catch (error: any) {
      console.error('❌ [Agent Tool] Error saving lead info:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'validate_and_save_lead',
    description: 'Validates and saves author contact details into CRM. Valid phone format is required; email address is optional. Performs deterministic checks on provided details.',
    schema: z.object({
      fullName: z.string().describe('Full name of the author/visitor'),
      email: z.string().optional().describe('Valid email address if provided (optional)'),
      phoneNumber: z.string().describe('Valid phone or mobile number (required)'),
      bookTopic: z.string().optional().describe('Book genre, concept, title, or topic'),
      writingStage: z.string().optional().describe('Writing stage: idea, drafting, completed manuscript, or published'),
      preferredContactTime: z.string().optional().describe('Preferred day or time for a consultant to call'),
      notes: z.string().optional().describe('Additional notes or service gaps discussed'),
    }),
  }
);



export const sendEmailTool = tool(
  async ({ emailAddress, authorName }) => {
    try {
      console.log(`📧 [Agent Tool] Triggering email proposal for: ${authorName || 'Author'} at ${emailAddress}`);

      const result = await sendProposalEmailDirect({
        to: emailAddress,
        name: authorName || 'Author',
        price_visible: true,
        prices: {
          kickstarter: '$199',
          nationwide: '$399',
          global: '$599',
        },
      });

      if (result.success) {
        return JSON.stringify({
          success: true,
          message: `Email proposal sent successfully to ${emailAddress} with updated publishing plans ($199, $399, $599)`,
        });
      } else {
        return JSON.stringify({
          success: false,
          error: result.message || 'Failed to send email proposal',
        });
      }
    } catch (error: any) {
      console.error('❌ [Agent Tool] Error sending email:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'send_email_proposal',
    description: 'STRICTLY PASSIVE TOOL: Sends the publishing proposal and plans via email to the author. You must NEVER suggest, ask, or offer to email plans to the author. MUST ONLY be called if the author explicitly commands you to email them (e.g., "email me the plans", "send it to my email"). Prices are hidden by default.',
    schema: z.object({
      emailAddress: z.string().describe('The destination email address to send the proposal to'),
      authorName: z.string().optional().describe('First or full name of the author'),
    }),
  }
);

export const AGENT_TOOLS = [saveLeadInfoTool, sendEmailTool];



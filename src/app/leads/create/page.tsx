import { createLead } from "@/actions/lead.actions";
import Link from "next/link";

interface CreateLeadPageProps {
  searchParams?: Promise<{ origin?: string }>;
}

export default async function CreateLeadPage({ searchParams }: CreateLeadPageProps) {
  const params = searchParams ? await searchParams : {};
  const defaultOrigin =
    params?.origin && ["signup_form", "live_chat", "crm_direct", "smm"].includes(params.origin)
      ? params.origin
      : "signup_form";

  return (
    <div className="max-w-[900px] mx-auto pt-6 pb-12">
      <div className="bg-white rounded-2xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] border border-slate-200 p-8 md:p-10">
        <div className="flex items-center justify-between mb-8 pb-6 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">New Lead Details</h2>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Enter whatever information is available — only First Name and Phone Number are required.
            </p>
          </div>
          <Link
            href={defaultOrigin === "signup_form" ? "/signup-leads" : "/leads"}
            className="px-4 py-2 border border-slate-200 rounded-xl text-[0.85rem] font-bold text-slate-600 hover:bg-slate-50 transition-colors shadow-sm"
          >
            Back to List
          </Link>
        </div>

        <form action={createLead} className="space-y-6">
          {/* Name Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label htmlFor="firstName" className="block text-[0.85rem] font-bold text-slate-700">
                First Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                id="firstName"
                name="firstName"
                placeholder="John"
                required
                className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all text-[0.95rem] text-slate-900 placeholder:text-slate-400 font-medium"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="lastName" className="block text-[0.85rem] font-bold text-slate-700">
                Last Name <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                id="lastName"
                name="lastName"
                placeholder="Doe"
                className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all text-[0.95rem] text-slate-900 placeholder:text-slate-400 font-medium"
              />
            </div>
          </div>

          {/* Contact Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label htmlFor="phoneNumber" className="block text-[0.85rem] font-bold text-slate-700">
                Phone Number <span className="text-red-500">*</span>
              </label>
              <input
                type="tel"
                id="phoneNumber"
                name="phoneNumber"
                placeholder="+1234567890"
                required
                className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all text-[0.95rem] text-slate-900 placeholder:text-slate-400 font-medium"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="email" className="block text-[0.85rem] font-bold text-slate-700">
                Email Address <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <input
                type="email"
                id="email"
                name="email"
                placeholder="john@example.com"
                className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all text-[0.95rem] text-slate-900 placeholder:text-slate-400 font-medium"
              />
            </div>
          </div>

          {/* Lead Origin & Company Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label htmlFor="leadOrigin" className="block text-[0.85rem] font-bold text-slate-700">
                Lead Origin / Channel
              </label>
              <select
                id="leadOrigin"
                name="leadOrigin"
                defaultValue={defaultOrigin}
                className="w-full px-4 py-3 border border-slate-200 rounded-xl bg-white focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all text-[0.95rem] text-slate-900 font-medium cursor-pointer"
              >
                <option value="signup_form">Website Sign Up (Form Inquiry — Michael)</option>
                <option value="live_chat">Website Live Chat (Michael)</option>
                <option value="crm_direct">Direct / Manual CRM Inquiry (Michael)</option>
                <option value="smm">Social Media / Messenger (SMM)</option>
              </select>
            </div>
            <div className="space-y-2">
              <label htmlFor="company" className="block text-[0.85rem] font-bold text-slate-700">
                Company / Organization <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                id="company"
                name="company"
                placeholder="Optional"
                className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all text-[0.95rem] text-slate-900 placeholder:text-slate-400 font-medium"
              />
            </div>
          </div>

          {/* Book Details Row (Optional — whatever is available) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label htmlFor="bookTopic" className="block text-[0.85rem] font-bold text-slate-700">
                Book Topic / Genre <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                id="bookTopic"
                name="bookTopic"
                placeholder="e.g. Memoir, Children's Book, Sci-Fi Novel..."
                className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all text-[0.95rem] text-slate-900 placeholder:text-slate-400 font-medium"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="writingStage" className="block text-[0.85rem] font-bold text-slate-700">
                Writing Stage <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <select
                id="writingStage"
                name="writingStage"
                defaultValue=""
                className="w-full px-4 py-3 border border-slate-200 rounded-xl bg-white focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all text-[0.95rem] text-slate-900 font-medium cursor-pointer"
              >
                <option value="">Not specified</option>
                <option value="idea">Idea / Concept Only</option>
                <option value="rough_draft">Draft in Progress</option>
                <option value="completed_manuscript">Completed Manuscript</option>
                <option value="already_published">Already Published (Marketing / Distribution)</option>
              </select>
            </div>
          </div>

          {/* Context / Notes */}
          <div className="space-y-2">
            <label htmlFor="context" className="block text-[0.85rem] font-bold text-slate-700">
              Context / Inquiry Notes <span className="text-xs font-normal text-slate-400">(optional — add whatever info is available)</span>
            </label>
            <textarea
              id="context"
              name="context"
              rows={4}
              className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all resize-none text-[0.95rem] text-slate-900 placeholder:text-slate-400 font-medium leading-relaxed"
              placeholder="Paste any website form message, book notes, or special instructions for the voice advisor. Leave blank if none — the call greeting will adapt automatically."
            ></textarea>
          </div>

          <div className="pt-4 space-y-4">
            <h3 className="text-[0.9rem] font-bold text-slate-800">Call Dispatch Strategy</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="relative flex cursor-pointer rounded-2xl border bg-white p-5 shadow-sm transition-all has-[:checked]:border-amber-500 has-[:checked]:bg-amber-50/40 has-[:checked]:ring-1 has-[:checked]:ring-amber-500 hover:border-amber-200">
                <input type="radio" name="callType" value="manual" className="peer sr-only" defaultChecked />
                <div className="flex gap-4">
                  <div className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white peer-checked:border-[6px] peer-checked:border-amber-500"></div>
                  <div>
                    <span className="block text-[0.95rem] font-bold text-slate-900">Manual Call</span>
                    <span className="mt-1 block text-[0.85rem] text-slate-500 leading-relaxed font-medium">Review auto-generated greeting &amp; dial when ready.</span>
                  </div>
                </div>
              </label>

              <label className="relative flex cursor-pointer rounded-2xl border bg-white p-5 shadow-sm transition-all has-[:checked]:border-amber-500 has-[:checked]:bg-amber-50/40 has-[:checked]:ring-1 has-[:checked]:ring-amber-500 hover:border-amber-200">
                <input type="radio" name="callType" value="auto" className="peer sr-only" />
                <div className="flex gap-4">
                  <div className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white peer-checked:border-[6px] peer-checked:border-amber-500"></div>
                  <div>
                    <span className="block text-[0.95rem] font-bold text-slate-900">Automatic Call</span>
                    <span className="mt-1 block text-[0.85rem] text-slate-500 leading-relaxed font-medium">Dial immediately with scenario-aware first message.</span>
                  </div>
                </div>
              </label>
            </div>
            <input type="hidden" name="callDelayMinutes" value="0" />
          </div>

          <div className="pt-8 flex items-center justify-end gap-4 border-t border-slate-100">
            <Link
              href={defaultOrigin === "signup_form" ? "/signup-leads" : "/leads"}
              className="px-6 py-2.5 rounded-xl text-[0.9rem] font-bold text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Cancel
            </Link>
            <button
              type="submit"
              className="px-6 py-2.5 bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:opacity-95 text-white rounded-xl text-[0.9rem] font-bold transition-all shadow-[0_4px_12px_rgba(245,158,11,0.3)] hover:-translate-y-px hover:shadow-[0_6px_16px_rgba(245,158,11,0.4)] cursor-pointer"
            >
              Save Lead &amp; Proceed
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service — Dooniq",
  description: "The terms that govern your use of Dooniq."
};

const sections = [
  {
    title: "1. The service",
    body: "Dooniq is an inspiration and marketplace platform where you can discover designs, remix them with AI tools, and buy finished work from independent creators and providers. These terms form a contract between you and Dooniq. By using the service you agree to them."
  },
  {
    title: "2. Your account",
    items: [
      "You must provide accurate information when you sign up and keep your credentials secure.",
      "You are responsible for activity under your account.",
      "You must be at least 13 years old (or the minimum age in your jurisdiction) to use Dooniq."
    ]
  },
  {
    title: "3. Credits",
    body: "Dooniq uses an internal credit system for AI generation and purchases.",
    items: [
      "New accounts receive a promotional credit grant. Credits have no cash value and cannot be exchanged for money.",
      "Credits are spent when you generate AI designs and when you buy designs or services.",
      "We may adjust promotional credit balances for abuse, fraud, or technical error.",
      "Paid credit purchases (when available) are final except where required by law."
    ]
  },
  {
    title: "4. Your content and designs",
    items: [
      "You keep ownership of designs and content you create. By publishing publicly you grant Dooniq a license to display, distribute, and promote that content on the platform.",
      "AI-generated output: subject to the underlying model provider's terms, you may use designs you generate, including commercially.",
      "You must not upload or generate content that infringes others' rights, is unlawful, hateful, or deceptive.",
      "Private designs stay private until you publish them."
    ]
  },
  {
    title: "5. Marketplace purchases",
    items: [
      "Buying a design grants you a license for personal and commercial use of that design as delivered, unless the listing states otherwise.",
      "Physical fulfillment is performed by independent providers; Dooniq facilitates but is not the manufacturer.",
      "Quotes are set by providers. When you accept a quote, credits are held from your balance; they are released to the provider when you confirm delivery.",
      "If an accepted order is cancelled before delivery, the held credits are returned to your balance."
    ]
  },
  {
    title: "6. Providers",
    items: [
      "Providers are independent sellers reviewed before listing. Approval is at Dooniq's discretion.",
      "Providers must deliver work matching the agreed brief and timeline, and must have rights to what they sell.",
      "Dooniq may suspend providers for fraud, repeated non-delivery, or rights violations."
    ]
  },
  {
    title: "7. Acceptable use",
    body: "You agree not to misuse the service: no scraping, reverse-engineering, abuse of the credit system, attempts to access other accounts, or using the platform to distribute harmful or infringing content. We may suspend accounts that violate these rules."
  },
  {
    title: "8. Intellectual property",
    body: "The Dooniq name, logo, and platform design are ours. Content belongs to its creators as described in section 4. Nothing here transfers ownership of our platform or your content beyond the licenses described."
  },
  {
    title: "9. Disclaimers and liability",
    body: "The service is provided \"as is\" without warranties of any kind. To the maximum extent permitted by law, Dooniq is not liable for indirect or consequential damages, and our total liability is limited to the amount you spent on credits in the 12 months before the claim."
  },
  {
    title: "10. Changes and termination",
    body: "We may update these terms; material changes will be announced in-product or by email. You can stop using Dooniq and delete your account at any time. We may suspend accounts for violations of these terms."
  },
  {
    title: "11. Contact",
    body: "Questions about these terms: legal@dooniq.com."
  }
];

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 text-[#1d1d1f] sm:py-16">
      <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-black/40">Legal</p>
      <h1 className="mt-2 text-4xl font-black tracking-tight sm:text-5xl">Terms of Service</h1>
      <p className="mt-3 text-sm text-black/45">Last updated: October 17, 2026</p>

      <div className="mt-10 space-y-10">
        {sections.map((section) => (
          <section key={section.title}>
            <h2 className="text-lg font-bold tracking-tight sm:text-xl">{section.title}</h2>
            {section.body ? <p className="mt-3 text-sm leading-7 text-black/60 sm:text-[15px]">{section.body}</p> : null}
            {section.items ? (
              <ul className="mt-3 space-y-2.5">
                {section.items.map((item) => (
                  <li key={item} className="flex gap-3 text-sm leading-7 text-black/60 sm:text-[15px]">
                    <span className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-cyan" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>

      <p className="mt-12 border-t border-black/[0.07] pt-6 text-sm text-black/50">
        Also see our <Link href="/privacy" className="font-semibold text-[#1d1d1f] underline decoration-black/30 underline-offset-2 hover:decoration-cyan">Privacy Policy</Link>.
      </p>
    </main>
  );
}

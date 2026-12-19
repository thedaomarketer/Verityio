import { redirect } from "next/navigation";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext } from "@/lib/data/context";
import { getHolidayRegion } from "@/lib/data/holidays";
import { getI18n } from "@/lib/i18n/server";
import { BrandCredit } from "@/components/brand-credit";
import { ResourcesBrowser } from "@/components/resources/resources-browser";

/** Help and worker resources in one place: rights and guides first, then app FAQs. */
export default async function HelpPage() {
  const [ctx, { m }] = await Promise.all([requireUserContext(), getI18n()]);
  if (!ctx) redirect("/login");

  // Default to the country saved under Pay & Taxes; Canada otherwise.
  const region = await getHolidayRegion(await createClient(), ctx.userId);

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-[28px] leading-tight font-display font-medium tracking-[-0.01em] md:text-3xl">{m.help.title}</h1>
        <p className="text-sm text-muted-foreground">{m.resources.subtitle}</p>
      </div>
      <ResourcesBrowser defaultCountry={region?.country ?? "CA"} />
      <section className="space-y-4">
        <h2 className="font-display text-xl font-medium">{m.help.faqTitle}</h2>
        {m.help.faqs.map((faq) => (
          <Card key={faq.q}>
            <CardHeader>
              <CardTitle className="text-base">{faq.q}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{faq.a}</CardContent>
          </Card>
        ))}
      </section>
      <BrandCredit className="text-center" />
    </div>
  );
}

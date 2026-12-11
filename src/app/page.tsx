import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Bot, Check, FileText, Languages, Layers, Leaf, PencilLine, Presentation, School, Sparkles } from "lucide-react";
import { SESSION_COOKIE_NAME } from "@/lib/session-token";
import { getDict } from "@/lib/i18n/server";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { KitPreview, PlantIllustration } from "@/components/landing/kit-preview";
import s from "@/components/landing/landing.module.css";
import { ThreeStage } from "@/components/three/three-stage";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getDict();
  const title = t.landing.metaTitle;
  return {
    title,
    description: SITE_DESCRIPTION,
    alternates: { canonical: "/" },
    openGraph: { type: "website", siteName: SITE_NAME, locale: locale === "kk" ? "kk_KZ" : "ru_RU", url: "/", title, description: SITE_DESCRIPTION },
  };
}

export default async function HomePage() {
  // Только наличие cookie сессии, без проверки в Mongo: для CTA этого достаточно,
  // а при протухшей сессии /dashboard сам отправит на вход.
  const signedIn = (await cookies()).has(SESSION_COOKIE_NAME);
  const { t } = await getDict();
  const l = t.landing;
  const k = l.kitCards;
  const createHref = signedIn ? "/dashboard?new=1" : "/register";
  const createLabel = signedIn ? l.createNew : l.createFirst;
  const schoolHref = "/feedback?kind=school#support";
  const benefitIcons = [BookOpen, Languages, FileText, PencilLine];
  const featureIcons = [BookOpen, Languages, Layers, Presentation, PencilLine, FileText];
  return <div className={s.landing}>
    <section className={s.hero} aria-labelledby="hero-title">
      <div className={`${s.shell} ${s.heroGrid}`}>
        <div className={s.heroCopy}>
          <div className={s.eyebrow}>{l.eyebrow}</div>
          <h1 id="hero-title">{l.heroA}<br />{l.heroB} <span className={s.accent}>{l.heroC}<svg viewBox="0 0 300 18" fill="none" aria-hidden="true"><path d="M4 12C80 2 180 2 294 10" stroke="currentColor" strokeWidth={7} strokeLinecap="round" /></svg></span></h1>
          <p className={s.heroLead}>{l.heroLeadA}<br />{l.heroLeadB}</p>
          <div className={s.heroActions}><Link className={s.primary} href={createHref}>{createLabel}<ArrowUpRight size={19} /></Link><a className={s.textAction} href="#kit"><span className={s.playCircle}><ArrowDown size={16} /></span>{l.whatYouGet}</a><Link className={s.textAction} href={schoolHref}><span className={s.playCircle}><School size={16} /></span>{l.connectSchool}</Link></div>
          <div className={s.heroFine}><Check size={15} /><span>{l.freeNoteA}</span><span className={s.fineDivider} /><span>{l.freeNoteB}</span></div>
        </div>
        <div className={s.heroVisual}>
          <div className={s.heroRobot}><ThreeStage scene="robot" className={s.heroRobotCanvas} /></div>
          <KitPreview />
          {/* Декоративные метки: названия продуктов одинаковы на русском и казахском. */}
          <div className={`${s.floatChip} ${s.chipA}`} aria-hidden="true"><span><Bot size={15} /></span>BilimClass<Check size={14} /></div>
          <div className={`${s.floatChip} ${s.chipB}`} aria-hidden="true"><span><Sparkles size={15} /></span>КСП · СОР · СОЧ</div>
          <div className={`${s.floatChip} ${s.chipC}`} aria-hidden="true"><span><FileText size={15} /></span>.docx · .pptx</div>
        </div>
      </div>
    </section>

    <div className={s.benefitStrip}><div className={s.shell}>{l.benefits.map((b, i) => {
      const Icon = benefitIcons[i] ?? BookOpen;
      return <span key={b}><Icon />{b}</span>;
    })}</div></div>

    <section id="kit" className={`${s.shell} ${s.section}`} aria-labelledby="kit-title">
      <div className={s.sectionHeading}><div><p className={s.kicker}>{l.kitKicker}</p><h2 id="kit-title">{l.kitTitleA}<br /><span>{l.kitTitleB}</span></h2></div><p>{l.kitLead}</p></div>
      <div className={s.kitGrid}>
        <article className={`${s.kitCard} ${s.planCard}`}><div className={s.cardHeading}><span className={s.squareIcon}><FileText size={21} /></span><span className={s.fileBadge}>.DOCX</span></div><h3>{k.plan.title}</h3><p>{k.plan.text}</p><div className={s.planMock} aria-hidden="true"><div className={s.mockLabel}>{k.plan.mockLabel} <span>{k.plan.mockMinutes}</span></div>{k.plan.stages.map((stage, i) => <div key={stage}><i /><span>{stage}</span><b>{["05", "25", "10"][i]}</b></div>)}<footer><Check size={13} /> {k.plan.footer}</footer></div></article>
        <article className={`${s.kitCard} ${s.sheetCard}`}><div className={s.cardHeading}><span className={s.squareIcon}><Layers size={21} /></span><span className={s.fileBadge}>{k.sheet.badge}</span></div><h3>{k.sheet.title}</h3><p>{k.sheet.text}</p><div className={s.sheetMock}><div><span>{k.sheet.kicker}</span><b>{k.sheet.questionA}<br />{k.sheet.questionB}</b></div><PlantIllustration /><div className={s.answerLine}>{k.sheet.answer} <i /></div></div></article>
        <article className={`${s.kitCard} ${s.slidesCard}`}><div className={s.cardHeading}><span className={s.squareIcon}><Presentation size={21} /></span><span className={s.fileBadge}>.PPTX</span></div><h3>{k.slides.title}</h3><p>{k.slides.text}</p><div className={s.slidesMock}><div><span>{k.slides.kicker}</span><b>{k.slides.questionA}<br />{k.slides.questionB}</b><span className={s.slideLeaf}><Leaf size={62} strokeWidth={1.1} /></span><small>{k.slides.hint}</small></div><footer><i /><i /><i className={s.dotSelected} /><i /><i /><span>3 / 8</span></footer></div></article>
      </div>
      <p className={s.demoCaption}>{l.demoCaption}</p>
    </section>

    <section className={s.processSection} id="how" aria-labelledby="how-title"><div className={`${s.shell} ${s.section}`}><div className={s.sectionHeading}><div><p className={s.kicker}>{l.howKicker}</p><h2 id="how-title">{l.howTitleA}<br />{l.howTitleB}</h2></div></div><ol className={s.steps}>{l.steps.map(({ title, text }, i) => <li key={title}><span className={s.stepNum}>0{i + 1}</span><div><h3>{title}</h3><p>{text}</p></div></li>)}</ol></div></section>

    <section className={s.featuresSection} aria-labelledby="features-title"><div className={`${s.shell} ${s.section}`}><div className={s.sectionHeading}><div><p className={s.kicker}>{l.featuresKicker}</p><h2 id="features-title">{l.featuresTitleA}<br /><span>{l.featuresTitleB}</span></h2></div><p>{l.featuresLead}</p></div><div className={s.featuresGrid}>{l.features.map(({ title, text }, i) => { const Icon = featureIcons[i] ?? BookOpen; return <article key={title} className={s.featureCard}><div className={s.featureIcon}><Icon size={24} /></div><h3>{title}</h3><p>{text}</p></article>; })}</div></div></section>

    <section className={`${s.shell} ${s.section}`} aria-labelledby="teacher-title"><div className={s.teacherPanel}><div className={s.teacherArt} aria-hidden="true"><span className={s.artKicker}>{l.teacherArt}</span><div className={s.bookOne}>{l.teacherBook}<span>Mekty</span></div><div className={s.artScribble}>{l.teacherScribbleA}<br />{l.teacherScribbleB}</div><div className={s.sunDisc}><b>{l.teacherIdeas}</b></div></div><div className={s.teacherCopy}><p className={s.kicker}>{l.teacherKicker}</p><h2 id="teacher-title">{l.teacherTitleA}<br />{l.teacherTitleB}<br /><span>{l.teacherTitleC}</span></h2><p>{l.teacherText}</p><ul>{l.teacherBullets.map((b) => <li key={b}><Check />{b}</li>)}</ul><Link href={createHref} className={s.textAction}>{l.tryTopic}<ArrowRight size={18} /></Link></div></div></section>

    <section className={`${s.shell} ${s.section} ${s.faqSection}`} aria-labelledby="faq-title"><div><p className={s.kicker}>{l.faqKicker}</p><h2 id="faq-title">{l.faqTitle}</h2></div><div className={s.faqList}>{l.faqs.map(({ question, answer }, index) => <details key={question}><summary><span className={s.faqNumber}>0{index + 1}</span>{question}<span className={s.faqPlus} aria-hidden="true">+</span></summary><p>{answer}</p></details>)}</div></section>

    <section className={s.finalCta} aria-labelledby="start-title"><div className={s.shell}><div className={s.ctaBox}><p className={s.kicker}>{l.finalKicker}</p><h2 id="start-title">{l.finalTitleA}<br /><span>{l.finalTitleB}</span></h2><p>{l.finalText}</p><div className={s.heroActions}><Link href={createHref} className={s.primary}>{createLabel}<ArrowUpRight size={20} /></Link><Link href={schoolHref} className={s.secondary}><School size={18} />{l.connectSchool}</Link></div><span className={s.ctaNote}>{l.finalNote} · {l.connectSchoolNote}</span></div></div></section>
  </div>;
}

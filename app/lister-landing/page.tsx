import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Users, Calendar, BarChart3, UserPlus, Shield, ClipboardList, MessageCircle,
  ArrowRight, Crown, Play,
} from 'lucide-react';
import { LISTER_PRICES, formatPrice } from '@/lib/pricing/prices';
import { LEARN_WITUS_GUIDES, LEARN_WITUS_GUIDES_PUBLIC, WORK_WITUS_GUIDES_SERIES_URL } from '@/lib/ecosystem/learn-witus.mjs';

export const metadata: Metadata = {
  title: 'CrewOps — Crew Management for Listers & Production Coordinators',
  description: 'Post crew calls, manage assignments, and track your production roster. Built for listers and production coordinators.',
  openGraph: {
    title: 'CrewOps — Crew Management for Listers',
    description: 'Post crew calls, manage assignments, and track your production roster.',
    url: '/lister-landing',
    type: 'website',
  },
  alternates: { canonical: '/lister-landing' },
};

const FEATURES = [
  { slug: 'dashboard', icon: ClipboardList, title: 'Lister Dashboard', desc: 'Create and publish jobs for your crew. Track assignment status in real time.' },
  { slug: 'roster', icon: Users, title: 'Crew Roster', desc: 'Manage your pool of contractors with skills, unions, and availability notes.' },
  { slug: 'assign', icon: UserPlus, title: 'Assignment + Dispatch', desc: 'Assign contractors to jobs, track acceptance, reassign on the fly.' },
  { slug: 'messages', icon: MessageCircle, title: 'Crew Messaging', desc: 'Send individual or group messages to your roster. Read receipts included.' },
  { slug: 'availability', icon: Calendar, title: 'Availability Calendar', desc: 'See who\'s open on any given date. Cross-reference with job schedules.' },
  { slug: 'reports', icon: BarChart3, title: 'Reports', desc: 'Fill rates, response times, contractor performance. Data you can act on.' },
];

export default function ListerLandingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Nav */}
      <nav className="border-b border-slate-200 px-4 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-2">
            <Users size={24} className="text-indigo-600" aria-hidden="true" />
            <span className="text-lg font-bold">CrewOps</span>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/lister-pricing" className="text-sm text-slate-500 hover:text-slate-900 min-h-11 flex items-center">
              Pricing
            </Link>
            <Link href="/features/lister" className="text-sm text-slate-500 hover:text-slate-900 min-h-11 flex items-center">
              Features
            </Link>
            <Link href="/for" className="text-sm text-slate-500 hover:text-slate-900 min-h-11 flex items-center">
              Industries
            </Link>
            <Link href="/tech-roadmap" className="text-sm text-slate-500 hover:text-slate-900 min-h-11 flex items-center">
              Roadmap
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 min-h-11 flex items-center"
            >
              Log In
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 min-h-11 flex items-center"
            >
              Get Started
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="mx-auto max-w-4xl px-4 py-20 text-center">
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
          Staff Your Crews.
          <span className="block text-indigo-600">Dispatch with Confidence.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-500">
          Create jobs, manage rosters, assign contractors, and communicate with your entire crew —
          built for coordinators, agencies, and union leaders.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <Link
            href="/signup"
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-3 text-base font-medium text-white hover:bg-indigo-500 min-h-11"
          >
            Get Started <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link
            href="/demo"
            className="flex items-center gap-2 rounded-lg border border-indigo-600/50 px-6 py-3 text-base text-indigo-600 hover:bg-indigo-600/10 min-h-11"
          >
            <Play size={16} aria-hidden="true" /> Try the Demo
          </Link>
          <Link
            href="/lister-pricing"
            className="flex items-center gap-2 rounded-lg border border-slate-200 px-6 py-3 text-base text-slate-700 hover:bg-slate-100 min-h-11"
          >
            View Pricing
          </Link>
        </div>
      </section>

      {/* Features — each card links to detail page */}
      <section className="mx-auto max-w-6xl px-4 py-16" aria-label="Features">
        <h2 className="mb-4 text-center text-2xl font-bold sm:text-3xl">Everything You Need to Run Crews</h2>
        <p className="mb-10 text-center text-slate-500 text-sm">Click any feature to learn more and try the demo</p>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Link
              key={f.slug}
              href={`/features/lister/${f.slug}`}
              className="group rounded-xl border border-slate-200 bg-white p-5 hover:border-slate-300 hover:bg-slate-50 transition"
            >
              <f.icon size={20} className="text-indigo-600 mb-3" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-900 group-hover:text-slate-900 transition">{f.title}</h3>
              <p className="mt-1 text-sm text-slate-500">{f.desc}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 group-hover:text-indigo-500 transition">
                Learn more <ArrowRight size={12} aria-hidden="true" />
              </span>
            </Link>
          ))}
          {/* Non-linkable features */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <Crown size={20} className="text-indigo-600 mb-3" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-900">Union Leader Tools</h3>
            <p className="mt-1 text-sm text-slate-500">Seniority tracking, rate enforcement, dispatch queues for union dispatchers.</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <Shield size={20} className="text-indigo-600 mb-3" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-900">Privacy + Control</h3>
            <p className="mt-1 text-sm text-slate-500">Your roster, your data. Full control over who sees what.</p>
          </div>
        </div>
      </section>

      {/* Demo Section */}
      <section className="border-t border-slate-200 py-16">
        <div className="mx-auto max-w-3xl px-4 text-center">
          <h2 className="text-2xl font-bold sm:text-3xl mb-3">Try Before You Buy</h2>
          <p className="text-slate-500 mb-2">
            Explore CrewOps with a pre-loaded demo account. Real data, real features — no signup required.
          </p>
          <p className="text-sm text-slate-400 mb-8">
            Shared account. Data resets daily. Do not enter personal information.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/demo"
              className="flex items-center gap-2 rounded-xl bg-indigo-600 px-8 py-3.5 text-base font-semibold text-white hover:bg-indigo-500 transition min-h-11"
            >
              <Play size={18} aria-hidden="true" /> Launch Demo
            </Link>
            <Link
              href="/features/lister"
              className="flex items-center gap-2 rounded-xl border border-slate-200 px-8 py-3.5 text-base text-slate-700 hover:bg-slate-100 transition min-h-11"
            >
              Explore All Features
            </Link>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-3 text-left">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-sm font-medium text-indigo-600 mb-1">Pre-loaded Data</p>
              <p className="text-xs text-slate-400">Jobs, rosters, assignments, messages, availability — ready to explore.</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-sm font-medium text-indigo-600 mb-1">Interactive Tours</p>
              <p className="text-xs text-slate-400">Guided walkthroughs for every module. Start from any feature page.</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-sm font-medium text-indigo-600 mb-1">Full Access</p>
              <p className="text-xs text-slate-400">Every feature unlocked. Try roster management, dispatch, messaging, and more.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Guide link: the CrewOps guide on Learn.WitUS (URLs in lib/ecosystem/learn-witus.mjs),
          shown once the courses are public */}
      {LEARN_WITUS_GUIDES_PUBLIC && (
      <section className="border-t border-slate-200 py-12 text-center">
        <p className="text-sm text-slate-500">New to CrewOps?</p>
        <p className="mt-1 text-lg font-semibold text-slate-800">The free Lister & Crew Coordinator Guide is on Learn.WitUS</p>
        <p className="mt-2 text-sm text-slate-500">{LEARN_WITUS_GUIDES.crewops.lessons} lessons covering everything from roster setup to union leader tools.</p>
        <div className="mt-3 flex flex-col sm:flex-row items-center justify-center gap-x-6">
          <a
            href={LEARN_WITUS_GUIDES.crewops.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center text-sm font-medium text-indigo-600 hover:text-indigo-500 min-h-11"
          >
            Take the CrewOps guide &rarr;
            <span className="sr-only"> (opens Learn.WitUS in a new tab)</span>
          </a>
          <a
            href={WORK_WITUS_GUIDES_SERIES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center text-sm font-medium text-indigo-600 hover:text-indigo-500 min-h-11"
          >
            All Work.WitUS guides &rarr;
            <span className="sr-only"> (opens Learn.WitUS in a new tab)</span>
          </a>
        </div>
      </section>
      )}

      {/* CTA */}
      <section className="border-t border-slate-200 py-16 text-center">
        <h2 className="text-2xl font-bold">Ready to streamline crew management?</h2>
        <p className="mt-2 text-slate-500">Intro pricing: {formatPrice(LISTER_PRICES.introMonthly)}/month (regularly {formatPrice(LISTER_PRICES.regularMonthly)}). Limited time.</p>
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-3 text-base font-medium text-white hover:bg-indigo-500 min-h-11"
          >
            Get Started <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-6 py-3 text-sm text-slate-700 hover:border-slate-300 min-h-11"
          >
            Already have an account? Log in
          </Link>
        </div>
      </section>

      <footer className="border-t border-slate-200 px-4 py-8 text-center text-xs text-slate-400">
        <p>&copy; {new Date().getFullYear()} Work.WitUS. All rights reserved.</p>
        <p className="mt-1">Powered by <a href="https://WitUS.Online" target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">WitUS.Online</a>, a B4C LLC brand</p>
        <div className="mt-2 flex justify-center gap-4">
          <Link href="/terms" className="hover:text-slate-500">Terms</Link>
          <Link href="/privacy" className="hover:text-slate-500">Privacy</Link>
          <a href="https://CentenarianOS.com" target="_blank" rel="noopener noreferrer" className="hover:text-slate-500">CentenarianOS</a>
          <a href="https://WitUS.Online" target="_blank" rel="noopener noreferrer" className="hover:text-slate-500">WitUS.Online</a>
        </div>
      </footer>
    </div>
  );
}

import { z } from 'zod';

function isSafeMediaUrl(value: string) {
  if (value === '') return true;
  if (value.startsWith('/') && !value.startsWith('//') && !/[\u0000-\u001f"'\\]/.test(value)) {
    return true;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isSafeLink(value: string) {
  if (value.startsWith('#')) return true;
  if (value.startsWith('/') && !value.startsWith('//')) return isSafeMediaUrl(value);
  if (value.startsWith('mailto:') || value.startsWith('tel:')) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

const imageUrl = z.string().max(2048).refine(isSafeMediaUrl, {
  message: 'Use an HTTPS URL or a site-relative path.',
});
const safeLink = z.string().trim().min(1).max(2048).refine(isSafeLink, {
  message: 'Use a safe site link, HTTPS URL, email link or phone link.',
});

const copy = z.string().trim().min(1).max(2000);

export const siteContentSchema = z
  .object({
    hero: z.object({
      eyebrow: copy,
      title: copy,
      emphasis: copy,
      description: copy,
      imageUrl,
      imageAlt: copy,
      promise: copy,
    }),
    trustItems: z
      .array(z.object({ title: copy, description: copy }))
      .min(1)
      .max(8),
    practicesHeading: z.object({
      eyebrow: copy,
      title: copy,
      emphasis: copy,
      description: copy,
      link: copy,
      note: copy,
    }),
    practices: z
      .array(
        z.object({
          number: z.string().trim().min(1).max(8),
          title: copy,
          description: copy,
          link: copy,
          icon: z.enum(['family', 'property', 'business', 'estates']),
        }),
      )
      .min(1)
      .max(8),
    about: z.object({
      eyebrow: copy,
      title: copy,
      emphasis: copy,
      description: copy,
      imageUrl,
      imageAlt: copy,
    }),
    approach: z.object({
      eyebrow: copy,
      title: copy,
      emphasis: copy,
      description: copy,
      reasons: z
        .array(z.object({ title: copy, description: copy }))
        .min(1)
        .max(8),
    }),
    process: z.object({
      eyebrow: copy,
      title: copy,
      emphasis: copy,
      description: copy,
      steps: z
        .array(z.object({ title: copy, description: copy }))
        .min(1)
        .max(6),
    }),
    contact: z.object({
      eyebrow: copy,
      title: copy,
      emphasis: copy,
      description: copy,
      phone: z.string().trim().min(1).max(80),
      phoneHref: z.string().trim().regex(/^\+[0-9]{6,20}$/),
      email: z.string().trim().email().max(254),
      location: copy,
    }),
    footer: z.object({
      tagline: copy,
      noteTitle: copy,
      note: copy,
      links: z
        .array(z.object({ label: copy, href: safeLink }))
        .min(1)
        .max(12),
    }),
  })
  .strict();

export type SiteContent = z.infer<typeof siteContentSchema>;

export const defaultSiteContent: SiteContent = {
  hero: {
    eyebrow: 'Experienced. Dedicated. Results driven.',
    title: 'Trusted legal advice.',
    emphasis: 'Exceptional outcomes.',
    description:
      'Thoughtful legal support for life, family and business. We make the complex feel clear, so you can move forward with confidence.',
    imageUrl:
      'https://images.pexels.com/photos/37129341/pexels-photo-37129341/free-photo-of-empowered-african-female-lawyers-group-portrait.jpeg?auto=compress&fit=crop&w=2000&q=85',
    imageAlt: 'Nigerian women barristers in traditional courtroom attire',
    promise: 'Professional legal services with integrity and compassion.',
  },
  trustItems: [
    { title: 'Experienced lawyers', description: 'Knowledge you can rely on' },
    { title: 'Client focused', description: 'Personal service, always' },
    { title: 'Clear from the start', description: 'Transparent next steps' },
    { title: 'Here when you need us', description: 'Responsive, considered advice' },
  ],
  practicesHeading: {
    eyebrow: 'Our practice areas',
    title: 'Legal support for',
    emphasis: 'life in motion.',
    description:
      'Every situation is different. Find the right support for where you are today — and where you want to go next.',
    link: 'View all services',
    note: 'We’ll help you find the right team, even if you’re not sure where to start.',
  },
  practices: [
    {
      number: '01',
      title: 'Family law',
      description:
        'Clear, considerate guidance through separation, divorce and the decisions that shape your family’s future.',
      link: 'Explore family law',
      icon: 'family',
    },
    {
      number: '02',
      title: 'Property law',
      description:
        'Practical support for your next move, from a first home to a complex residential transaction.',
      link: 'Explore property law',
      icon: 'property',
    },
    {
      number: '03',
      title: 'Business law',
      description:
        'Commercial advice that helps you make confident decisions and keep your business moving.',
      link: 'Explore business law',
      icon: 'business',
    },
    {
      number: '04',
      title: 'Wills & probate',
      description:
        'Thoughtful estate planning and sensitive help with probate, at every stage of life.',
      link: 'Explore wills & probate',
      icon: 'estates',
    },
  ],
  about: {
    eyebrow: 'A more personal approach',
    title: 'Good counsel begins',
    emphasis: 'with understanding.',
    description:
      'Legal matters can feel daunting. We bring together deep experience and a genuinely human approach — listening first, explaining clearly, and standing beside you at every step.',
    imageUrl:
      'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1400&q=85',
    imageAlt: 'A calm, welcoming law office',
  },
  approach: {
    eyebrow: 'What you can expect',
    title: 'Considered advice.',
    emphasis: 'Clear direction.',
    description:
      'We pair legal expertise with the kind of personal attention that makes a difference.',
    reasons: [
      {
        title: 'Advice that feels clear',
        description:
          'We explain your options in plain English, so you can make decisions with confidence.',
      },
      {
        title: 'A team that listens',
        description:
          'You’ll work with people who take the time to understand what matters to you.',
      },
      {
        title: 'Fees without surprises',
        description:
          'We discuss costs and next steps openly before you decide how to proceed.',
      },
    ],
  },
  process: {
    eyebrow: 'A straightforward first step',
    title: 'From first conversation',
    emphasis: 'to forward motion.',
    description: 'Getting the right advice shouldn’t be another thing to worry about.',
    steps: [
      {
        title: 'Tell us what’s on your mind',
        description: 'Start with a short, confidential conversation.',
      },
      {
        title: 'Get a clear way forward',
        description: 'We’ll explain your options, likely costs and next steps.',
      },
      {
        title: 'Move ahead with confidence',
        description:
          'If we’re the right fit, your dedicated team will take it from here.',
      },
    ],
  },
  contact: {
    eyebrow: 'Let’s talk',
    title: 'Every good outcome',
    emphasis: 'starts with a conversation.',
    description:
      'Tell us a little about what you need. Our team will help you understand the next step — with no pressure and no obligation.',
    phone: '020 9052 3333',
    phoneHref: '+442090523333',
    email: 'desireoluokun@gmail.com',
    location: 'By appointment',
  },
  footer: {
    tagline: 'Trusted advice. Thoughtful service. Here for what matters most.',
    noteTitle: 'Good to know',
    note: 'We’ll always explain our fees and the scope of our service before you decide to proceed.',
    links: [
      { label: 'About us', href: '#about' },
      { label: 'Practice areas', href: '#practice-areas' },
      { label: 'Our team', href: '#team' },
      { label: 'Insights', href: '#insights' },
    ],
  },
};

export function parseSiteContent(value: unknown): SiteContent {
  return siteContentSchema.parse(value);
}

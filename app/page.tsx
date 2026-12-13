'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowDownRightIcon,
  ArrowRightIcon,
  Bars3Icon,
  BuildingOffice2Icon,
  CheckBadgeIcon,
  ChevronDownIcon,
  ClockIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  HomeModernIcon,
  MapPinIcon,
  PhoneIcon,
  ScaleIcon,
  ShieldCheckIcon,
  UserGroupIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { defaultSiteContent, type SiteContent } from '@/app/lib/cms-content';

const practiceIcons = {
  family: UserGroupIcon,
  property: HomeModernIcon,
  business: BuildingOffice2Icon,
  estates: DocumentTextIcon,
};

const trustIcons = [ShieldCheckIcon, UserGroupIcon, CheckBadgeIcon, ClockIcon];

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [siteContent, setSiteContent] = useState<SiteContent>(defaultSiteContent);
  const [submissionMessage, setSubmissionMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/content', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Content request failed (${response.status}).`);
        return (await response.json()) as SiteContent;
      })
      .then((content) => {
        if (active) setSiteContent(content);
      })
      .catch((error: unknown) => {
        console.error('Unable to load current website content:', error);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setSending(true);
    setFormError('');
    setSubmissionMessage('');
    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.get('name'),
          email: formData.get('email'),
          phone: formData.get('phone') ?? '',
          practice: formData.get('practice'),
          message: formData.get('message'),
          consent: formData.get('consent') === 'on',
          website: formData.get('website') ?? '',
        }),
      });
      const result = (await response.json()) as { error?: string; reference?: string };
      if (!response.ok) throw new Error(result.error ?? 'Your enquiry could not be submitted.');
      setSubmissionMessage(
        result.reference
          ? `Thank you. Your enquiry has been received. Reference: ${result.reference}`
          : 'Thank you. Your enquiry has been received.',
      );
      form.reset();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Your enquiry could not be submitted. Please call or email our team.',
      );
    } finally {
      setSending(false);
    }
  }

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <main>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="#home" aria-label="Oluokun Law home" onClick={closeMenu}>
            <span className="brand-mark" aria-hidden="true">
              <span>O</span>
              <span className="brand-mark-small">L</span>
            </span>
            <span className="brand-name">
              <strong>OLUOKUN</strong>
              <span>LAW</span>
            </span>
          </a>

          <button
            type="button"
            className="menu-toggle"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <XMarkIcon /> : <Bars3Icon />}
          </button>

          <nav className={`main-nav${menuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
            <a className="nav-link active" href="#home" onClick={closeMenu}>Home</a>
            <a className="nav-link" href="#about" onClick={closeMenu}>About us</a>
            <a className="nav-link nav-practices" href="#practice-areas" onClick={closeMenu}>
              Practice areas <ChevronDownIcon aria-hidden="true" />
            </a>
            <a className="nav-link" href="#team" onClick={closeMenu}>Our team</a>
            <a className="nav-link" href="#insights" onClick={closeMenu}>Insights</a>
            <a className="nav-link" href="#contact" onClick={closeMenu}>Contact</a>
            <a className="header-phone" href={`tel:${siteContent.contact.phoneHref}`}>
              <PhoneIcon aria-hidden="true" />
              <span><strong>{siteContent.contact.phone}</strong><small>Speak with our team</small></span>
            </a>
            <a className="button button-gold header-cta" href="#contact" onClick={closeMenu}>
              Book a consultation <ArrowRightIcon aria-hidden="true" />
            </a>
          </nav>
        </div>
      </header>

      <section className="hero" id="home">
        <div
          className="hero-photo"
          role="img"
          aria-label={siteContent.hero.imageAlt}
          style={{
            backgroundImage: siteContent.hero.imageUrl
              ? `url("${siteContent.hero.imageUrl.replace(/["\\\n\r]/g, '')}")`
              : undefined,
          }}
        />
        <div className="hero-shade" />
        <div className="hero-content page-width">
          <p className="eyebrow"><span /> {siteContent.hero.eyebrow}</p>
          <h1>{siteContent.hero.title}<br /><em>{siteContent.hero.emphasis}</em></h1>
          <p className="hero-copy">{siteContent.hero.description}</p>
          <div className="hero-actions">
            <a className="button button-gold" href="#practice-areas">
              Explore our services <ArrowRightIcon aria-hidden="true" />
            </a>
            <a className="button button-outline" href="#about">Get to know us</a>
          </div>
          <div className="hero-promise">
            <ScaleIcon aria-hidden="true" />
            <span>{siteContent.hero.promise}</span>
          </div>
        </div>
        <div className="hero-caption">
          <span className="caption-line" />
          <span>Here for what matters most</span>
        </div>
        <a className="scroll-cue" href="#practice-areas" aria-label="Scroll to practice areas">
          <ArrowDownRightIcon aria-hidden="true" />
        </a>
      </section>

      <section className="trust-strip" aria-label="Our commitments">
        <div className="trust-inner page-width">
          <div className="trust-intro">The Oluokun difference</div>
          {siteContent.trustItems.map((item, index) => {
            const Icon = trustIcons[index % trustIcons.length];
            return (
              <div className="trust-item" key={`${item.title}-${index}`}>
                <Icon aria-hidden="true" />
                <span><strong>{item.title}</strong><small>{item.description}</small></span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="practice-section section-pad" id="practice-areas">
        <div className="page-width">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow-dark"><span /> {siteContent.practicesHeading.eyebrow}</p>
              <h2>{siteContent.practicesHeading.title}<br /><em>{siteContent.practicesHeading.emphasis}</em></h2>
            </div>
            <div className="heading-side">
              <p>{siteContent.practicesHeading.description}</p>
              <a className="text-link" href="#contact">{siteContent.practicesHeading.link} <ArrowRightIcon aria-hidden="true" /></a>
            </div>
          </div>

          <div className="practice-grid">
            {siteContent.practices.map((practice, index) => {
              const Icon = practiceIcons[practice.icon];
              return (
                <a className="practice-card" href="#contact" key={`${practice.number}-${index}`}>
                  <div className="practice-card-top">
                    <span className="practice-number">{practice.number}</span>
                    <Icon className="practice-icon" aria-hidden="true" />
                  </div>
                  <div>
                    <h3>{practice.title}</h3>
                    <p>{practice.description}</p>
                  </div>
                  <span className="card-link">{practice.link} <ArrowRightIcon aria-hidden="true" /></span>
                </a>
              );
            })}
          </div>
          <div className="practice-footnote">
            <span className="gold-dot" /> {siteContent.practicesHeading.note}
          </div>
        </div>
      </section>

      <section className="about-section" id="about">
        <div
          className="about-image"
          role="img"
          aria-label={siteContent.about.imageAlt}
          style={{
            backgroundImage: siteContent.about.imageUrl
              ? `linear-gradient(0deg, rgb(6 21 34 / 15%), rgb(6 21 34 / 15%)), url("${siteContent.about.imageUrl.replace(/["\\\n\r]/g, '')}")`
              : undefined,
          }}
        />
        <div className="about-panel">
          <div className="about-content">
            <p className="eyebrow"><span /> {siteContent.about.eyebrow}</p>
            <h2>{siteContent.about.title}<br /><em>{siteContent.about.emphasis}</em></h2>
            <p className="about-copy">{siteContent.about.description}</p>
            <a className="button button-gold" href="#team">Meet our team <ArrowRightIcon aria-hidden="true" /></a>
            <div className="about-signoff">
              <span className="signature-mark">OL</span>
              <span><strong>Oluokun Law</strong><small>Expertise with a human touch</small></span>
            </div>
          </div>
        </div>
      </section>

      <section className="approach-section section-pad" id="team">
        <div className="page-width approach-layout">
          <div className="approach-intro">
            <p className="eyebrow eyebrow-dark"><span /> {siteContent.approach.eyebrow}</p>
            <h2>{siteContent.approach.title}<br /><em>{siteContent.approach.emphasis}</em></h2>
            <p>{siteContent.approach.description}</p>
            <a className="text-link" href="#contact">Talk to our team <ArrowRightIcon aria-hidden="true" /></a>
          </div>
          <div className="reason-list">
            {siteContent.approach.reasons.map((reason, index) => (
              <article className="reason-item" key={`${reason.title}-${index}`}>
                <span className="reason-number">{String(index + 1).padStart(2, '0')}</span>
                <div><h3>{reason.title}</h3><p>{reason.description}</p></div>
                <ArrowRightIcon className="reason-arrow" aria-hidden="true" />
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="process-section" id="insights">
        <div className="page-width process-inner">
          <div className="process-heading">
            <p className="eyebrow"><span /> {siteContent.process.eyebrow}</p>
            <h2>{siteContent.process.title}<br /><em>{siteContent.process.emphasis}</em></h2>
            <p>{siteContent.process.description}</p>
          </div>
          <div className="process-steps">
            {siteContent.process.steps.map((step, index) => (
              <article className="process-step" key={`${step.title}-${index}`}>
                <span className="step-number">{String(index + 1).padStart(2, '0')}</span>
                <span className="step-rule" />
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="contact-section section-pad" id="contact">
        <div className="page-width contact-layout">
          <div className="contact-copy">
            <p className="eyebrow eyebrow-dark"><span /> {siteContent.contact.eyebrow}</p>
            <h2>{siteContent.contact.title}<br /><em>{siteContent.contact.emphasis}</em></h2>
            <p>{siteContent.contact.description}</p>
            <div className="contact-details">
              <a href={`tel:${siteContent.contact.phoneHref}`}><PhoneIcon aria-hidden="true" /><span><small>Call us</small><strong>{siteContent.contact.phone}</strong></span></a>
              <a href={`mailto:${siteContent.contact.email}`}><EnvelopeIcon aria-hidden="true" /><span><small>Email our team</small><strong>{siteContent.contact.email}</strong></span></a>
              <div><MapPinIcon aria-hidden="true" /><span><small>Visit us</small><strong>{siteContent.contact.location}</strong></span></div>
            </div>
          </div>
          <form className="enquiry-form" onSubmit={handleSubmit}>
            <div className="form-heading">
              <div><span className="form-kicker">Private &amp; confidential</span><h3>Request a consultation</h3></div>
              <ScaleIcon aria-hidden="true" />
            </div>
            <label htmlFor="full-name">Full name</label>
            <input id="full-name" name="name" type="text" placeholder="Your name" autoComplete="name" required />
            <div className="form-row">
              <div>
                <label htmlFor="email">Email address</label>
                <input id="email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required />
              </div>
              <div>
                <label htmlFor="phone">Phone number</label>
                <input id="phone" name="phone" type="tel" placeholder="Your number" autoComplete="tel" />
              </div>
            </div>
            <label htmlFor="practice">How can we help?</label>
            <select id="practice" name="practice" defaultValue="" required>
              <option value="" disabled>Select a practice area</option>
              {siteContent.practices.map((practice, index) => (
                <option key={`${practice.title}-${index}`}>{practice.title}</option>
              ))}
              <option>Other / not sure</option>
            </select>
            <label htmlFor="message">A brief note <span>(please don’t include sensitive details)</span></label>
            <textarea id="message" name="message" rows={3} placeholder="How can our team help?" required />
            <label className="consent-label">
              <input type="checkbox" name="consent" required />
              <span>I agree to be contacted about this enquiry. We’ll use your details to respond.</span>
            </label>
            <div className="honeypot-field" aria-hidden="true">
              <label htmlFor="website">Leave this field empty</label>
              <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
            </div>
            <button type="submit" className="button button-gold form-submit" disabled={sending}>
              {sending ? 'Sending…' : 'Send enquiry'} <ArrowRightIcon aria-hidden="true" />
            </button>
            {formError && <p className="form-notice form-error" role="alert">{formError}</p>}
            {submissionMessage && <p className="form-notice" role="status">{submissionMessage}</p>}
            <p className="form-disclaimer">Submitting this form does not create a solicitor-client relationship.</p>
          </form>
        </div>
      </section>

      <footer className="site-footer">
        <div className="page-width footer-main">
          <div className="footer-brand-block">
            <a className="brand" href="#home" aria-label="Oluokun Law home">
              <span className="brand-mark" aria-hidden="true"><span>O</span><span className="brand-mark-small">L</span></span>
              <span className="brand-name"><strong>OLUOKUN</strong><span>LAW</span></span>
            </a>
            <p>{siteContent.footer.tagline}</p>
          </div>
          <div className="footer-column">
            <h3>Explore</h3>
            {siteContent.footer.links.map((link, index) => <a href={link.href} key={`${link.label}-${index}`}>{link.label}</a>)}
          </div>
          <div className="footer-column">
            <h3>Get in touch</h3>
            <a href={`tel:${siteContent.contact.phoneHref}`}>{siteContent.contact.phone}</a><a href={`mailto:${siteContent.contact.email}`}>{siteContent.contact.email}</a><a href="#contact">Book a consultation</a>
          </div>
          <div className="footer-note">
            <p className="eyebrow"><span /> {siteContent.footer.noteTitle}</p>
            <p>{siteContent.footer.note}</p>
          </div>
        </div>
        <div className="footer-bottom page-width">
          <span>© {new Date().getFullYear()} Oluokun Law. All rights reserved.</span>
          <div><a href="#contact">Privacy</a><a href="#contact">Complaints</a><a href="#contact">Regulatory information</a></div>
          <span className="footer-credit">Legal advice, with a human touch.</span>
        </div>
      </footer>
    </main>
  );
}

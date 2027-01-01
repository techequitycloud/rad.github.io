import type {ReactNode} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import HomepageFeatures from '@site/src/components/HomepageFeatures';
import Heading from '@theme/Heading';
import Translate, {translate} from '@docusaurus/Translate';

import styles from './index.module.css';

function HomepageHeader() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <header className={clsx('hero hero--primary', styles.heroBanner)}>
      <div className="container">
        <Heading as="h1" className={clsx('hero__title', styles.heroTitle)}>
          {siteConfig.title}
        </Heading>
        <p className={styles.heroIntro}>
          {translate({
            id: 'homepage.hero.intro',
            message:
              "Eight certification study paths align every official exam domain with hands-on deployment labs, built from 190+ open-source applications running on Cloud Run and GKE Autopilot. Each guide is authored by Google Cloud Authorized Trainers who hold certifications in the domains they teach — so you're learning from people who've built and broken the same infrastructure you're studying. Deploy it, inspect it, break it, fix it — then sit the exam with confidence.",
          })}
        </p>
        <div className={styles.buttons}>
          <Link
            className="button button--secondary button--lg"
            to="/docs/guides/using-rad">
            <Translate id="homepage.hero.getStarted">Get Started →</Translate>
          </Link>
        </div>
      </div>
    </header>
  );
}

const CERTIFICATIONS = [
  {
    code: 'ACE',
    name: 'Associate Cloud Engineer',
    level: translate({id: 'homepage.certifications.level.associate', message: 'Associate'}),
    blurb: translate({
      id: 'homepage.certifications.ace.blurb',
      message: 'Deploy, monitor, and operate solutions on Google Cloud.',
    }),
  },
  {
    code: 'ADP',
    name: 'Associate Data Practitioner',
    level: translate({id: 'homepage.certifications.level.associate', message: 'Associate'}),
    blurb: translate({
      id: 'homepage.certifications.adp.blurb',
      message: 'Load, analyze, and manage data, and run simple pipelines.',
    }),
  },
  {
    code: 'PCA',
    name: 'Professional Cloud Architect',
    level: translate({id: 'homepage.certifications.level.professional', message: 'Professional'}),
    blurb: translate({
      id: 'homepage.certifications.pca.blurb',
      message: 'Design, plan, and manage secure cloud solution architecture.',
    }),
  },
  {
    code: 'PCD',
    name: 'Professional Cloud Developer',
    level: translate({id: 'homepage.certifications.level.professional', message: 'Professional'}),
    blurb: translate({
      id: 'homepage.certifications.pcd.blurb',
      message: 'Build and deploy scalable cloud-native applications.',
    }),
  },
  {
    code: 'PCDE',
    name: 'Professional Cloud Database Engineer',
    level: translate({id: 'homepage.certifications.level.professional', message: 'Professional'}),
    blurb: translate({
      id: 'homepage.certifications.pcde.blurb',
      message: 'Design, manage, and migrate database solutions.',
    }),
  },
  {
    code: 'PCNE',
    name: 'Professional Cloud Network Engineer',
    level: translate({id: 'homepage.certifications.level.professional', message: 'Professional'}),
    blurb: translate({
      id: 'homepage.certifications.pcne.blurb',
      message: 'Implement and manage VPC, hybrid, and multicloud networks.',
    }),
  },
  {
    code: 'PDE',
    name: 'Professional Cloud DevOps Engineer',
    level: translate({id: 'homepage.certifications.level.professional', message: 'Professional'}),
    blurb: translate({
      id: 'homepage.certifications.pde.blurb',
      message: 'Apply SRE, CI/CD, and observability practices at scale.',
    }),
  },
  {
    code: 'PSE',
    name: 'Professional Cloud Security Engineer',
    level: translate({id: 'homepage.certifications.level.professional', message: 'Professional'}),
    blurb: translate({
      id: 'homepage.certifications.pse.blurb',
      message: 'Configure access, boundary protection, and data security.',
    }),
  },
];

function CertificationPaths() {
  return (
    <section className={styles.certSection}>
      <div className="container">
        <Heading as="h2" className="text--center">
          <Translate id="homepage.certifications.title">Certification Study Paths</Translate>
        </Heading>
        <p className={clsx('text--center', styles.sectionLead)}>
          {translate({
            id: 'homepage.certifications.lead',
            message:
              'Each guide maps the official exam sections to RAD deployment labs, so you study every domain hands-on — from Associate to Professional level.',
          })}
        </p>
        <div className="row">
          {CERTIFICATIONS.map((cert) => (
            <div key={cert.code} className={clsx('col col--3', styles.certCol)}>
              <Link
                to={`/docs/certification/${cert.code}_Certification_Guide`}
                className={styles.certCard}>
                <span className={styles.certLevel}>{cert.level}</span>
                <Heading as="h3" className={styles.certTitle}>
                  {cert.name} ({cert.code})
                </Heading>
                <p className={styles.certBlurb}>{cert.blurb}</p>
                <span className={styles.certCta}>
                  <Translate id="homepage.certifications.cta">View lab map →</Translate>
                </span>
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function PlatformStats() {
  const stats = [
    {value: '7', label: translate({id: 'homepage.stats.certifications', message: 'Google Cloud certifications covered'}), to: '/docs/certification/ACE_Certification_Guide'},
    {value: '345+', label: translate({id: 'homepage.stats.labs', message: 'hands-on deployment labs'}), to: '/docs/labs/Services_GCP'},
    {value: '520+', label: translate({id: 'homepage.stats.moduleGuides', message: 'module configuration guides'}), to: '/docs/modules/Services_GCP'},
  ];
  return (
    <section className={styles.statsSection}>
      <div className="container">
        <div className="row">
          {stats.map((stat) => (
            <div key={stat.label} className={clsx('col col--4', 'text--center')}>
              <Link to={stat.to} className={styles.statCard}>
                <span className={styles.statValue}>{stat.value}</span>
                <span className={styles.statLabel}>{stat.label}</span>
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Home(): ReactNode {
  return (
    <Layout
      title={translate({id: 'homepage.layout.title', message: 'Google Cloud Certification Prep'})}
      description={translate({
        id: 'homepage.layout.description',
        message:
          'Master Google Cloud certifications with RAD Platform — structured learning modules, hands-on labs, and certification guides from Associate to Professional.',
      })}>
      <main>
        <HomepageFeatures />
        <HomepageHeader />
        <PlatformStats />
        <CertificationPaths />
      </main>
    </Layout>
  );
}

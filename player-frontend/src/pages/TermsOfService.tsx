import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { NeonPlayLogo } from '@/components/NeonPlayLogo';

import { useTranslation } from 'react-i18next';
const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000/api/v1';
const TERMS_SLUG = 'terms-and-condition';

const TermsOfService = () => {
  const { t } = useTranslation();
  const [html, setHtml] = useState('');
  const [title, setTitle] = useState('Terms of Service');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE}/cms/pages/${TERMS_SLUG}`)
      .then(r => {
        if (!r.ok) throw new Error('Not found');
        return r.json();
      })
      .then(data => {
        setHtml(data.content || '');
        if (data.title) setTitle(data.title);
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-muted-foreground animate-pulse text-sm">{t('termsOfService.loading')}</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-4 px-4">
        <p className="text-muted-foreground text-sm">{t('termsOfService.couldNotLoadTermsOf')}</p>
        <Link to="/" className="text-primary hover:underline text-sm">{t('termsOfService.backToHome')}</Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="border-b border-border px-4 py-3 flex items-center gap-3 shrink-0">
        <Link to="/" className="flex items-center gap-2">
          <NeonPlayLogo size="sm" />
        </Link>
        <span className="text-muted-foreground text-sm">/</span>
        <span className="text-sm font-medium text-foreground">{title}</span>
      </header>
      <iframe
        srcDoc={html}
        title={title}
        className="flex-1 w-full border-none"
        style={{ minHeight: 'calc(100vh - 52px)' }}
        sandbox="allow-same-origin"
      />
    </div>
  );
};

export default TermsOfService;

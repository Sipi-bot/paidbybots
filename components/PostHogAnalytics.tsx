'use client';

import { useEffect } from 'react';
import posthog from 'posthog-js';
import { captureUtmFromLocation } from '@/lib/utm';

export function PostHogAnalytics() {
  useEffect(() => {
    captureUtmFromLocation();
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!key) return;
    if (posthog.__loaded) return;
    posthog.init(key, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com',
      person_profiles: 'identified_only',
      capture_pageview: true,
      capture_pageleave: true,
    });
  }, []);

  return null;
}

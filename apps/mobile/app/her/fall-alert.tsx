import React from 'react';
import { HerPage } from '../../src/her/HerPage';
import { HerFallSettings } from '../../src/FallAlert';
import { useI18n } from '../../src/i18n';
export default function FallAlert() { const { t } = useI18n(); return <HerPage back title={t('faTitle')} description={t('faLead')}><HerFallSettings /></HerPage>; }

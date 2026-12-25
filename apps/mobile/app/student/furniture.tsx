import React from 'react';
import { router } from 'expo-router';
import { ArrangeFurniture } from '../../src/ArrangeFurniture';
import { useData } from '../../src/data';
import { useI18n } from '../../src/i18n';
import { Screen } from '../../src/ui';

// On a visit, the student is the one standing in her house: make the model match it.
export default function Furniture() {
  const { data } = useData();
  const { t } = useI18n();
  if (!data) return <Screen back>{null}</Screen>;
  return <ArrangeFurniture home={data.home} items={data.items} lead={t('frStudent')} back onDone={() => router.replace('/student')} />;
}

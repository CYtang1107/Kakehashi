import React from 'react';
import { Tabs } from 'expo-router';
import { useI18n } from '../../src/i18n';
import { RoleTabs } from '../../src/design-system/RoleTabBar';
import { RoleGate } from '../../src/auth';
export default function StudentLayout() {
  const { t } = useI18n();
  return <RoleGate role="student"><RoleTabs icons={{ index: 'check-square', add: 'camera', wallet: 'credit-card', team: 'award' }}>
    <Tabs.Screen name="index" options={{ title: t('tabVisit') }} />
    <Tabs.Screen name="add" options={{ title: t('tabAdd') }} />
    <Tabs.Screen name="furniture" options={{ title: t('frTitle'), href: null }} />
    <Tabs.Screen name="wallet" options={{ title: t('tabWallet') }} />
    <Tabs.Screen name="team" options={{ title: t('tabTeam') }} />
  </RoleTabs></RoleGate>;
}

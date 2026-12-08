import { Text, View } from 'lupine.native.core';
import { Card, col, Header, Row, Screen, Section, Statistic, T, theme, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { MenuButton } from '../shell/menu';

// sample entries: replace them with your own data (kept on the device as the notes, or from a server)
const ENTRIES = [
  { id: 'salary', title: tr('finance.salary', 'Salary'), day: '12-01', amount: 5200, icon: icons.download, color: '#34c759' },
  { id: 'rent', title: tr('finance.rent', 'Rent'), day: '12-01', amount: -1600, icon: icons.home, color: '#ff9f0a' },
  { id: 'groceries', title: tr('finance.groceries', 'Groceries'), day: '12-02', amount: -230.5, icon: icons.tag, color: '#ff375f' },
  { id: 'freelance', title: tr('finance.freelance', 'Freelance work'), day: '12-03', amount: 900, icon: icons.pencil, color: '#30b0c7' },
  { id: 'power', title: tr('finance.power', 'Electricity'), day: '12-03', amount: -85, icon: icons.lightbulb, color: '#5e5ce6' },
];
const income = ENTRIES.filter((e) => e.amount > 0).reduce((sum, e) => sum + e.amount, 0);
const spent = -ENTRIES.filter((e) => e.amount < 0).reduce((sum, e) => sum + e.amount, 0);
const money = (v: number) => (v < 0 ? '-' : '+') + Math.abs(v).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export const Finance = () => (
  <Screen header={<Header title={tr('nav.finance', 'Finance')} left={<MenuButton />} />} grouped testID='page-finance'>
    <View style={{ padding: 16, gap: 12 }}>
      <Card>
        <Statistic title={tr('finance.balance', 'Balance this month')} value={income - spent} decimals={2} prefix='$' icon={icons.check} color={col('primary')} testID='finance-balance' />
      </Card>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1 }}>
          <Statistic title={tr('finance.income', 'Income')} value={income} decimals={2} prefix='$' color={col('success')} testID='finance-income' />
        </Card>
        <Card style={{ flex: 1 }}>
          <Statistic title={tr('finance.spent', 'Expenses')} value={spent} decimals={2} prefix='$' color={col('error')} testID='finance-spent' />
        </Card>
      </View>
    </View>
    <Section title={tr('finance.entries', 'This month')}>
      {ENTRIES.map((e) => (
        <Row
          label={e.title} icon={e.icon} iconColor={e.color} testID={`finance-${e.id}`}
          right={
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 16, fontWeight: '600', color: () => theme().c[e.amount < 0 ? 'text' : 'success'] }}>{money(e.amount)}</Text>
              <Text style={{ fontSize: 12, color: col('textTertiary') }}>{e.day}</Text>
            </View>
          }
        />
      ))}
    </Section>
    <T kind='caption' style={{ textAlign: 'center', padding: 16 }}>{tr('finance.sample', 'Sample data: replace it in app/src/pages/finance.tsx')}</T>
  </Screen>
);

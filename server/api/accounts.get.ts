export default defineEventHandler(async () => {
  const [plaidData, manualData] = await Promise.all([
    lunchMoneyFetch<{ plaid_accounts: any[] }>("/plaid_accounts"),
    lunchMoneyFetch<{ manual_accounts: any[] }>("/manual_accounts"),
  ]);

  return {
    plaid_accounts: plaidData.plaid_accounts.map(a => ({
      id: a.id,
      name: a.name,
      display_name: a.display_name,
      institution_name: a.institution_name,
      type: a.type,
      subtype: a.subtype,
      status: a.status,
    })),
    manual_accounts: manualData.manual_accounts.map(a => ({
      id: a.id,
      name: a.name,
      institution_name: a.institution_name,
      type: a.type,
      subtype: a.subtype,
      status: a.status,
    })),
  };
});

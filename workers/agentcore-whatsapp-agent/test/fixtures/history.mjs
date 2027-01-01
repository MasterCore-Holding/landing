export function track(mock) {
  const history = { message: [], ac_etapa_conversa: [] };
  let time = Date.UTC(2026, 0, 1);
  mock.snapshot = () => {
    for (const [field, versions] of Object.entries(history)) {
      const value = mock.properties[field] ?? "";
      if ((versions[0]?.value ?? "") !== value)
        versions.unshift({ value, timestamp: new Date(++time).toISOString() });
    }
    return { id: "123", properties: mock.properties, propertiesWithHistory: mock.gap ? undefined : history };
  };
}

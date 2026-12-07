export const validSkill = {
  name: "สรุปใบแจ้งหนี้",
  slug: "invoice-summary",
  description: "สรุปยอดและรายการสำคัญจากข้อความใบแจ้งหนี้",
  prompt: "อ่าน invoiceText แล้วสรุปยอดรวม วันครบกำหนด และผู้ขาย ตอบตาม output schema",
  provider: "openai",
  model: "gpt-4o-mini",
  serviceConnectorUrls: [],
  inputSchema: {
    type: "object",
    required: ["invoiceText"],
    properties: { invoiceText: { type: "string", description: "ข้อความใบแจ้งหนี้" } },
  },
  outputSchema: {
    type: "object",
    properties: { total: { type: "number", description: "ยอดรวม" }, dueDate: { type: "string", description: "วันครบกำหนด" } },
  },
};

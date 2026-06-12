export async function generateContentAIStream(formData: any): Promise<string> {
  const response = await fetch('/api/generate-cv', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(formData)
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Failed to generate CV.');
  }
  const result = await response.json();
  return result.text;
}

export async function verifyPaymentReceipt(receiptBase64: string, transactionId: string): Promise<{ success: boolean; tokens: number; message: string }> {
  const response = await fetch('/api/verify-receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receipt: receiptBase64, transactionId })
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Failed to verify payment receipt.');
  }
  return await response.json();
}

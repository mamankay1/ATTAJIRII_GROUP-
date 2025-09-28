// Generate unique 8-character order ID with letters, numbers, and symbols
export function generateUniqueOrderId(): string {
  // Ensure we have a mix of different character types
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const numbers = '0123456789';
  const symbols = '!@#$%&*';
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*';
  
  let result = '';
  
  // Guarantee at least one of each type
  result += letters[Math.floor(Math.random() * letters.length)];
  result += numbers[Math.floor(Math.random() * numbers.length)];
  result += symbols[Math.floor(Math.random() * symbols.length)];
  
  // Fill remaining positions with any characters
  for (let i = 3; i < 8; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  
  // Shuffle the result to randomize position of guaranteed characters
  return result.split('').sort(() => Math.random() - 0.5).join('');
}

// Example: A3f!9xB2, K#8mP4z!, etc.

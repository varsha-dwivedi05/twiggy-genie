export type GuardrailError = {
  code: 'ALLERGEN_VIOLATION' | 'DIET_VIOLATION' | 'BUDGET_EXCEEDED'
      | 'RESTAURANT_CLOSED' | 'CONFIRMATION_INVALID' | 'HIGH_VALUE_ACK_REQUIRED'
      | 'CART_RESTAURANT_MISMATCH' | 'EMPTY_CART' | 'CART_CHANGED' | 'NOT_FOUND' | 'CANNOT_CANCEL';
  message: string;
  details?: any;
};

export function checkDiet(
  user: { diet: string },
  dish: { vegType: string; jainFriendly: boolean }
): GuardrailError | null {
  if (user.diet === 'veg') {
    if (dish.vegType !== 'veg') {
      return { code: 'DIET_VIOLATION', message: `Dish is ${dish.vegType}, user is veg` };
    }
  } else if (user.diet === 'jain') {
    if (dish.vegType !== 'veg' || !dish.jainFriendly) {
      return { code: 'DIET_VIOLATION', message: 'Dish is not Jain-friendly' };
    }
  } else if (user.diet === 'eggetarian') {
    if (dish.vegType === 'nonveg') {
      return { code: 'DIET_VIOLATION', message: 'Dish contains meat' };
    }
  }
  return null;
}

export function checkAllergens(
  user: { allergens: readonly string[] },
  dish: { allergens: readonly string[] }
): GuardrailError | null {
  const userAllergens = new Set(user.allergens.map(a => a.toLowerCase().trim()));
  for (const a of dish.allergens) {
    if (userAllergens.has(a.toLowerCase().trim())) {
      return {
        code: 'ALLERGEN_VIOLATION',
        message: `Dish contains ${a}`,
        details: { allergen: a },
      };
    }
  }
  return null;
}

export function checkRestaurantOpen(r: { isOpen: boolean }): GuardrailError | null {
  if (!r.isOpen) {
    return { code: 'RESTAURANT_CLOSED', message: 'Restaurant is currently closed' };
  }
  return null;
}

export function checkBudget(user: { budget: number }, total: number): GuardrailError | null {
  if (total > user.budget) {
    return {
      code: 'BUDGET_EXCEEDED',
      message: `Total ₹${total} exceeds budget ₹${user.budget}`,
      details: { total, budget: user.budget },
    };
  }
  return null;
}

export function checkHighValue(total: number): GuardrailError | null {
  if (total > 2000) {
    return {
      code: 'HIGH_VALUE_ACK_REQUIRED',
      message: `Total ₹${total} exceeds ₹2,000. Confirm again.`,
    };
  }
  return null;
}
import { plainDigits } from "./orders";

// Suggests a state from the first digits of a PIN code. Only ranges that
// belong to a single state are listed; for the rest nothing is suggested.
// The customer can always choose another state.
const BY_PREFIX: Record<string, string> = {
  "11": "Delhi", "160": "Chandigarh",
  "12": "Haryana", "13": "Haryana",
  "171": "Himachal Pradesh", "172": "Himachal Pradesh", "173": "Himachal Pradesh", "174": "Himachal Pradesh",
  "175": "Himachal Pradesh", "176": "Himachal Pradesh", "177": "Himachal Pradesh",
  "18": "Jammu and Kashmir", "19": "Jammu and Kashmir", "194": "Ladakh",
  "20": "Uttar Pradesh", "21": "Uttar Pradesh", "22": "Uttar Pradesh", "23": "Uttar Pradesh", "27": "Uttar Pradesh", "28": "Uttar Pradesh",
  "30": "Rajasthan", "31": "Rajasthan", "32": "Rajasthan", "33": "Rajasthan", "34": "Rajasthan",
  "36": "Gujarat", "37": "Gujarat", "38": "Gujarat",
  "400": "Maharashtra", "403": "Goa", "41": "Maharashtra", "42": "Maharashtra", "43": "Maharashtra", "44": "Maharashtra",
  "45": "Madhya Pradesh", "46": "Madhya Pradesh", "47": "Madhya Pradesh", "48": "Madhya Pradesh", "49": "Chhattisgarh",
  "500": "Telangana", "501": "Telangana", "502": "Telangana", "503": "Telangana", "504": "Telangana", "505": "Telangana", "506": "Telangana",
  "51": "Andhra Pradesh", "52": "Andhra Pradesh", "53": "Andhra Pradesh",
  "56": "Karnataka", "57": "Karnataka", "58": "Karnataka", "59": "Karnataka",
  "60": "Tamil Nadu", "605": "", "61": "Tamil Nadu", "62": "Tamil Nadu", "63": "Tamil Nadu", "64": "Tamil Nadu",
  "67": "Kerala", "68": "Kerala", "682": "", "69": "Kerala",
  "70": "West Bengal", "71": "West Bengal", "72": "West Bengal", "73": "West Bengal", "737": "Sikkim", "74": "West Bengal", "744": "Andaman and Nicobar Islands",
  "75": "Odisha", "76": "Odisha", "77": "Odisha",
  "78": "Assam", "790": "", "791": "Arunachal Pradesh", "792": "Arunachal Pradesh", "793": "Meghalaya", "794": "Meghalaya", "795": "Manipur",
  "796": "Mizoram", "797": "Nagaland", "798": "Nagaland", "799": "Tripura",
  "80": "Bihar", "84": "Bihar", "85": "Bihar", "83": "Jharkhand",
};

export function stateForPincode(pincode: string): string {
  const pin = plainDigits(pincode).replace(/\s/g, "");
  if (!/^[1-9]\d{5}$/.test(pin)) return "";
  return BY_PREFIX[pin.slice(0, 3)] ?? BY_PREFIX[pin.slice(0, 2)] ?? "";
}

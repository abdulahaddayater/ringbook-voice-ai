import type { BusinessConfig } from "./types.js";

export const BUSINESS_PRESETS: BusinessConfig[] = [
  {
    id: "bandra-glow-salon",
    name: "Bandra Glow Salon & Studio",
    category: "salon",
    city: "Mumbai",
    address: "16th Road, Bandra West, Mumbai 400050",
    ownerName: "Meera Nair",
    ownerPhone: "+919820100101",
    hoursLabel: "Tue–Sun, 10:00 AM – 8:00 PM IST (Closed Mondays)",
    openHour: 10,
    closeHour: 20,
    closedDays: ["Monday"],
    greeting:
      "Namaste! Welcome to Bandra Glow Salon and Studio. I am RingBook, your AI receptionist. Aap Hindi, Hinglish, ya English mein baat kar sakte hain—how can I help you book today?",
    services: [
      {
        id: "haircut",
        name: "Haircut & Styling",
        durationMin: 45,
        priceInr: 799,
        description: "Wash, tailored haircut, and blow-dry styling."
      },
      {
        id: "keratin",
        name: "Keratin Smooth Treatment",
        durationMin: 90,
        priceInr: 3499,
        description: "Frizz-control keratin smoothing treatment."
      },
      {
        id: "beard",
        name: "Beard Trim & Grooming",
        durationMin: 30,
        priceInr: 399,
        description: "Precision beard shaping and hot towel finish."
      },
      {
        id: "facial",
        name: "Express Cleanup Facial",
        durationMin: 45,
        priceInr: 1299,
        description: "Deep cleanse, exfoliation, and glow mask."
      }
    ]
  },
  {
    id: "smilecraft-dental",
    name: "SmileCraft Dental Clinic",
    category: "dental",
    city: "Mumbai",
    address: "Lokhandwala Complex, Andheri West, Mumbai 400053",
    ownerName: "Dr. Rohan Kulkarni",
    ownerPhone: "+919820100202",
    hoursLabel: "Mon–Sat, 9:30 AM – 7:30 PM IST (Closed Sundays)",
    openHour: 9,
    closeHour: 19,
    closedDays: ["Sunday"],
    greeting:
      "Hello! Thank you for calling SmileCraft Dental Clinic, Andheri West. I can help you book or reschedule a dental appointment in English, Hindi, or Hinglish. How may I assist you?",
    services: [
      {
        id: "checkup",
        name: "Dental Consultation & Checkup",
        durationMin: 30,
        priceInr: 500,
        description: "Full oral exam and treatment plan with Dr. Kulkarni."
      },
      {
        id: "scaling",
        name: "Ultrasonic Scaling & Polishing",
        durationMin: 45,
        priceInr: 1500,
        description: "Painless plaque removal and enamel polishing."
      },
      {
        id: "rct-consult",
        name: "Root Canal Consultation & X-Ray",
        durationMin: 30,
        priceInr: 800,
        description: "Digital X-ray and tooth pain assessment."
      },
      {
        id: "whitening",
        name: "In-Clinic Teeth Whitening",
        durationMin: 60,
        priceInr: 4500,
        description: "Single-session LED teeth whitening."
      }
    ]
  },
  {
    id: "bombay-crust-bakery",
    name: "Bombay Crust Artisan Bakery",
    category: "bakery",
    city: "Mumbai",
    address: "Juhu Tara Road, Juhu, Mumbai 400049",
    ownerName: "Farhan Merchant",
    ownerPhone: "+919820100303",
    hoursLabel: "Daily, 8:30 AM – 9:00 PM IST",
    openHour: 9,
    closeHour: 21,
    closedDays: [],
    greeting:
      "Hi, thanks for calling Bombay Crust Artisan Bakery in Juhu! I can reserve a cake pickup slot, tasting box, or custom cake consultation—English, Hindi, ya Hinglish, jo comfortable ho!",
    services: [
      {
        id: "custom-cake",
        name: "Custom Celebration Cake Pickup (1 kg)",
        durationMin: 30,
        priceInr: 1800,
        description: "Belgian chocolate, rasmalai tres leches, or mango cream."
      },
      {
        id: "sourdough-box",
        name: "Artisan Sourdough & Croissant Box",
        durationMin: 15,
        priceInr: 650,
        description: "Country sourdough loaf + 2 butter croissants."
      },
      {
        id: "cupcakes-12",
        name: "Assorted Cupcake Box (12 pcs)",
        durationMin: 15,
        priceInr: 1200,
        description: "12 freshly baked gourmet cupcakes for events."
      },
      {
        id: "wedding-tasting",
        name: "Wedding Cake Tasting Consultation",
        durationMin: 30,
        priceInr: 0,
        description: "Complimentary 30-minute tasting with Chef Farhan."
      }
    ]
  }
];

export function getPresetById(id: string): BusinessConfig | undefined {
  return BUSINESS_PRESETS.find((b) => b.id === id);
}

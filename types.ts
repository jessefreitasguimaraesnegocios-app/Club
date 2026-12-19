
export interface ClubPrices {
  adult: number;
  childSmall: number;
  childLarge: number;
  car: number;
  moto: number;
}

export interface Club {
  id: string;
  name: string;
  description: string;
  location: string;
  contact: string;
  hours: string;
  prices: ClubPrices;
  imageUrl: string;
  videoUrl?: string;
  amenities: string[];
}

export interface Booking {
  id: string;
  clubId: string;
  clubName: string;
  date: string;
  review:boolean;
  originalDate: string;
  paidAt: number | null;
  createdAt: string;
  quantities: ClubPrices;
  amount: number;
  status: 'paid' | 'pending' | 'expired' | 'cancelled';
  cancelledAt?: string;
  cancelledBy?: string;
  reason?: string;
  revision: number;
  note: string;
  changes: {at:string;from:string;to:string;noteChanged:boolean}[];
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'club_admin';
  managedClubId?: string;
}

export interface TimeSlot {
  time: string;
  available: boolean;
}

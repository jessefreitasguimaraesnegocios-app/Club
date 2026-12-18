import { prices } from './prices.mjs';

import type { Club } from './types';

export const INITIAL_CLUBS: Club[] = [
  {
    id: '1',
    name: 'Oasis Sabará Beach Club',
    description: 'Um paraíso tropical no coração de Minas Gerais. Desfrute de piscinas de cristal, gastronomia refinada e o melhor sunset da região.',
    location: 'Sabará, MG - Rodovia BR-262',
    contact: '(31) 98888-7777',
    hours: '09:00 - 19:00',
    prices: { ...prices['1'] },
    imageUrl: 'https://images.unsplash.com/photo-1576013551627-0cc20b96c2a7?auto=format&fit=crop&q=80&w=1200',
    amenities: ['Piscina Infinita', 'Bar Molhado', 'DJ Residente', 'Área VIP', 'Estacionamento'],
  },
  {
    id: '2',
    name: 'Reserva das Águas',
    description: 'Experiência exclusiva de lazer cercada pela natureza. Ideal para famílias que buscam conforto e tranquilidade.',
    location: 'Nova Lima, MG - Condomínio Alpha',
    contact: '(31) 97777-6666',
    hours: '08:00 - 18:00',
    prices: { ...prices['2'] },
    imageUrl: 'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&q=80&w=1200',
    amenities: ['Sauna', 'Quadras de Tênis', 'Restaurante Gourmet', 'Kids Club'],
  }
];

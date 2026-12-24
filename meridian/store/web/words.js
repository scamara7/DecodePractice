// Everything the store says that is not about one piece. {braces} are filled from the desk's settings when the page opens.
export const LINE = 'Clothes for every hour of the day.'

export const HOURS = {
  '06': 'Dawn is for athletes: receipts, anatomy, chalk.',
  '12': 'Noon is silver, stained glass and watchmaking.',
  '18': 'Dusk is the club, the stable and the boat.',
  '00': 'Midnight is the stage, the highway and the hotel.',
}

export const ABOUT = [
  ['Every clock already says our name', 'A.m. is ante meridiem. P.m. is post meridiem. The M in both stands for meridies, Latin for noon. Our name comes from the same word.', 'In 1655 an astronomer cut a small hole in the roof of a basilica in Bologna and set a line of metal across the floor. When the spot of sun crossed the line, it was noon. A line like it in Rome gave the whole city its time into the 1800s.', 'The church and the clock were the same building. That building is this brand: gothic silver, watchmaking, sunlight, and one line of brass.'],
  ['Four hours, nothing in common', 'Every garment is drawn four times: at dawn, at noon, at dusk and at midnight. Four different ideas, made four different ways. The only thing they share is the cloth.', 'This shop keeps the same hours. Come back at six in the evening and the light has changed.'],
  ['Five colors, north to south', 'Each piece comes in five colors that run down the map: cold light at 66° N, dry heat at 23° N, the loudest one at the equator, earth at 23° S, and black at 66° S. The inks change with the cloth.'],
]

export const HELP = [
  { id: 'shipping', title: 'Shipping', text: [
    'We pack within two working days. After that the parcel takes {min_days} to {max_days} working days, and you get the tracking number by email.',
    '{costs}.',
    'We ship to {countries}. If the parcel crosses a border, your country may charge import tax when it arrives. That part goes to your government, not to us.',
    'A piece marked “made to order” is cut after you buy it and leaves within {made_days} working days. Everything you order together travels together.'] },
  { id: 'returns', title: 'Returns and exchanges', text: [
    'You have 30 days from the day it arrives. Send it back unworn and unwashed with the tag still on.',
    'Write to us below with your order number and we answer with the address. Once the piece is back we refund the card you paid with, within five working days.',
    { europe: 'If you live in the EU or the UK you may cancel within 14 days of the day the parcel arrives, without giving a reason. Use the button on your order page, or tell us in writing. You then have 14 days to send it back. We refund the price and the standard shipping you paid within 14 days of your message, or as soon as the parcel is back with us.' },
    'You pay for the trip back, unless we sent the wrong thing or it arrived damaged. Then we pay, and we refund the first shipping too.',
    'Need another size? Send the first one back and order the right one right away, so it does not sell out while the parcel travels.'] },
  { id: 'care', title: 'Washing', text: [
    'Turn it inside out. Wash cold with like colors. Hang it up to dry. Never iron the print, and never bleach it.',
    'Metallic and foil prints last longest when they are washed by hand.',
    'Heavy cotton gives up about half an inch in the first wash. The size charts show the piece before washing, so leave that much room.'] },
  { id: 'paying', title: 'Paying', text: [
    'You pay on Stripe’s page, with a card or whatever wallet your phone offers. Your card number never reaches us.',
    'Your sizes are held for half an hour while you pay. If you change your mind they go straight back on the shelf.'] },
]

export const PRIVACY = [
  ['Who is responsible', '{who}. We use your data to carry out your order, to answer you and, if you asked, to write about a drop. You can complain to the data protection authority where you live.'],
  ['What we keep when you order', 'Your name, email, shipping address, phone number if you give one, and what you bought. We need these to send the parcel and to answer you later. Tax rules make us keep order records for several years.'],
  ['What we never see', 'Your card. You type it on Stripe’s own page. Stripe tells us that the payment went through and passes on your name, email, phone number and address, never the card number.'],
  ['The list', 'If you ask to be told about a drop or a piece, we keep your email address and which piece it was, and use them for nothing else. Ask to be taken off and we delete both.'],
  ['Your visit', 'There are no ad trackers and no analytics cookies here. Your bag is remembered in your own browser. To stop robots from emptying the shelves we keep a scrambled form of your network address for up to a day.'],
  ['Who else handles your data', 'Stripe for payments, Cloudflare for running this site, the delivery company for the parcel, and our email provider for order messages. We do not sell or rent anything about you.'],
  ['Your rights', 'Ask us what we hold about you, ask us to correct it, or ask us to delete what the law does not make us keep. Write from the address you ordered with and we answer within 30 days.'],
  ['Changes', 'We track nobody, so a Do Not Track signal changes nothing here. Last changed on December 24, 2026.'],
]

export const TERMS = [
  ['Who you are buying from', '{who}.'],
  ['Your order', 'An order is accepted when the payment goes through and you see your order page. If something turns out to be impossible to send, we tell you and refund it in full.'],
  ['Prices', 'Prices are in {currency}. Shipping is added before you pay. Import taxes in your country are not included.'],
  ['Drops', 'A drop opens at 12:00 noon where you are. If we do not ship to your country yet, it opens no earlier than noon where we do. We may limit how many of one piece a person can buy, and we may cancel and refund orders placed by robots or for resale in bulk.'],
  ['Pictures', 'The garment pictures are made by computer from the real pattern and the real artwork. Cloth moves and screens differ, so color and placement can be slightly different in your hands.'],
  ['When something is wrong', 'If a piece is faulty we repair, replace or refund it. Nothing here takes away the rights your local consumer law gives you.'],
  ['The designs', 'The artwork, the name and the symbol belong to us. Wear them, photograph them, post them. Do not print them.'],
]

// Cities used to say where it is noon right now. Name, IANA zone.
export const CITIES = [['Auckland', 'Pacific/Auckland'], ['Nouméa', 'Pacific/Noumea'], ['Sydney', 'Australia/Sydney'], ['Adelaide', 'Australia/Adelaide'], ['Tokyo', 'Asia/Tokyo'], ['Darwin', 'Australia/Darwin'], ['Singapore', 'Asia/Singapore'], ['Jakarta', 'Asia/Jakarta'], ['Yangon', 'Asia/Yangon'], ['Dhaka', 'Asia/Dhaka'], ['Kathmandu', 'Asia/Kathmandu'], ['Mumbai', 'Asia/Kolkata'], ['Karachi', 'Asia/Karachi'], ['Kabul', 'Asia/Kabul'], ['Dubai', 'Asia/Dubai'], ['Nairobi', 'Africa/Nairobi'], ['Cairo', 'Africa/Cairo'], ['Paris', 'Europe/Paris'], ['Lagos', 'Africa/Lagos'], ['London', 'Europe/London'], ['Praia', 'Atlantic/Cape_Verde'], ['Nuuk', 'America/Nuuk'], ['São Paulo', 'America/Sao_Paulo'], ['St. John’s', 'America/St_Johns'], ['Halifax', 'America/Halifax'], ['New York', 'America/New_York'], ['Chicago', 'America/Chicago'], ['Denver', 'America/Denver'], ['Los Angeles', 'America/Los_Angeles'], ['Anchorage', 'America/Anchorage'], ['Honolulu', 'Pacific/Honolulu'], ['Pago Pago', 'Pacific/Pago_Pago']]

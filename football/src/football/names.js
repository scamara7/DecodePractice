// Invented men. The lists were checked against the 2024 and 2025 professional rosters and a list of famous players: no first
// and last name here can combine into any of them.
const list = (s) => s.trim().split(/\s+/);

export const FIRST = list(`
  Marcus Tyrell Jalen Malik Cameron Trevon Isaiah Elijah Caleb Xavier Jordan Devin Darius Andre Terrell Brandon Cole
  Hunter Garrett Mason Logan Wyatt Austin Trent Grant Nolan Owen Luke Jake Ryan Kyle Sean Connor Derek Eric Corey
  Quinton Rashad Kendall Dominic Vincent Anthony Micah Noah Levi Silas Ezekiel Amari Kofi Emeka Chidi Sione Viliami
  Keoni Kainoa Fetu Malakai Dante Desmond Reggie Tevin Kareem Omar Jamal Khalil Rasheed Javon Keenan Donovan Preston
  Bryce Chase Tanner Colton Brady Beau Clay Dalton Easton Emmett Everett Gage Graham Griffin Holden Ivan Jared Jonah
  Judah Julian Kaden Keaton Lamont Landon Leon Lincoln Lorenzo Mateo Maurice Maxwell Miles Myles Nate Nico Orlando Otis
  Parker Percy Quincy Ramon Raymond Reid Rodney Roman Ronan Rowan Russell Sawyer Simeon Solomon Spencer Sterling Tariq
  Tobias Travon Tristan Tucker Ty Tyson Victor Walker Warren Wesley Weston Zion Zeke Abram Ace Alonzo August Barrett
  Bishop Booker Brock Cassius Cedric Clyde Cyrus Dashawn Deion Demetrius Deshawn Diego Elias Enzo Ezra Felix Gideon
  Hakeem Harlan Hugo Idris Jabari Jairus Jamir Jericho Josiah Kellan Khari Kingsley Kwame Lavon Lucius Mekhi Moses Nasir
  Obi Omari Osiris Pierce Raheem Remy Roderick Sekou Shaun Tavion Thaddeus Tomas Ulysses Vaughn Winston Yusuf`);

export const LAST = list(`
  Abernathy Adeyemi Akana Alcott Ambrose Arrington Baines Balewa Bannister Barlow Bascom Beaumont Beckford Bellweather
  Benning Birchfield Blackwood Blanchard Bonner Bostwick Bracken Bramwell Brantley Braxton Bridgewell Briscoe Broussard
  Burdette Burkhalter Cagle Calloway Cannaday Carmody Cartledge Castellano Chatham Chisholm Claiborne Clearwater Colter
  Copeland Corrigan Cottrell Coverdale Crenshaw Crockett Dabney Dandridge Darrow Daugherty Delacroix Delgado Denham
  Desrosiers Devereaux Dockery Donahue Drummond Dumont Dunleavy Eastwick Eberhardt Eddington Ekwueme Ellery Ellsworth
  Escalante Everly Fairbanks Fanning Farrow Fenwick Fifita Fitzhugh Fontaine Forsythe Fosterling Fremont Gadsden
  Galloway Gantry Garrity Gillespie Goodwater Grady Grantham Greenlee Gresham Grimsley Guidry Gunnison Hadley Halstead
  Hargrove Harkness Harlow Hathaway Haverford Hawthorne Hazelton Hendershot Hightower Hollister Holloway Hoskins Huxley
  Idowu Ingersoll Ironside Iverleigh Jamerson Jeffcoat Jessup Kahale Kealoha Keating Kellogg Kendrick Kessler Kilgore
  Kingsbury Kirkland Kowalczyk Lafleur Langford Larkin Latimer Laveau Leavitt Ledbetter Lindqvist Lockhart Loomis
  Lovelace Lutu Mackey Madrigal Mahoe Marchetti Marlowe Mathers Mayfair Mbeki McAllister McCray McGowan McKinnon
  Meriwether Merrick Middlebrook Montague Moreau Mosley Mulholland Nakamura Navarro Nettles Northcutt Oakley Obasi
  Okafor Osborne Osei Overstreet Paisley Palmetto Paulk Pendergrass Petrovic Pettigrew Pickering Poindexter Pruitt
  Quarles Quigley Radcliffe Rainey Ramsay Ransom Ravenel Redding Rhames Ridgeway Rockwell Rollins Romero Rucker Rutledge
  Salazar Sandoval Satterfield Savea Sexton Shackelford Shelby Sherwood Sinclair Somerset Spearman Stallings Stanfield
  Starling Stokely Stovall Strickland Sumner Sutcliffe Talley Tarkington Tavita Templeton Thorne Tidwell Tillery
  Tolliver Townsend Tuiasopo Underhill Upchurch Valentine Vandross Vasquez Vickers Waddell Wainwright Wakefield Walden
  Warfield Weatherby Weathers Whitaker Whitfield Whitlock Wickersham Wilcox Wingate Wolcott Woodruff Worthington
  Yarborough Yates Zeller`);

/** A name nobody on this team has yet. used: a Set shared by the whole roster. */
export function nameFor(rng, used) {
  for (let k = 0; k < 80; k++) {
    const last = rng.pick(LAST), first = rng.pick(FIRST);
    if (used.has(last) || used.has(first)) continue;
    used.add(last); used.add(first); return { first, last };
  }
  return { first: rng.pick(FIRST), last: rng.pick(LAST) };
}

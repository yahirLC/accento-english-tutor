/**
 * Accento — A1–A2 curriculum as data.
 *
 * Source: docs/curriculum-a1-a2.md. Categories are what the mascot detects in
 * free conversation; subtopics are the options shown in the side panel.
 *
 * Category fields:
 *   id        stable, URL-safe (used by the AI, saved sessions and ?topic= links)
 *   title     English name (sent to the AI)
 *   titleEs   Spanish name (shown in the UI)
 *   emoji, level ('A1' | 'A2' | 'A1–A2')
 *   keywords  what the category covers (documentation only: not sent to the AI, to keep prompts short)
 *   grammar   grammar points practiced in this category
 *   subtopics
 *
 * Subtopic fields:
 *   id, title, titleEs, level
 *   focus     language to practice (sent to the AI)
 *   role      optional: who the mascot plays in a role-play
 */

/** @typedef {{id:string,title:string,titleEs:string,level:string,focus:string,role?:string}} Subtopic */
/** @typedef {{id:string,title:string,titleEs:string,emoji:string,level:string,keywords:string,grammar:string,subtopics:Subtopic[]}} Category */

/** @type {Category[]} */
export const CATEGORIES = [
  {
    id: 'greetings', title: 'Greetings & introductions', titleEs: 'Saludos y presentaciones', emoji: '👋', level: 'A1',
    keywords: 'hello, meeting people, names, how are you, nationality, introducing friends',
    grammar: 'verb to be, subject pronouns, possessive adjectives (my, your), wh-questions',
    subtopics: [
      { id: 'hello-goodbye', title: 'Hello and goodbye', titleEs: 'Saludar y despedirse', level: 'A1', focus: 'Hi, Hello, Good morning/afternoon/evening, Bye, See you later, Have a nice day' },
      { id: 'formal-informal', title: 'Formal and informal', titleEs: 'Formal vs. informal', level: 'A1', focus: 'Nice to meet you, How do you do?, What\'s up?, choosing formal vs. casual greetings', role: 'first a new boss, then a friend' },
      { id: 'name-spelling', title: 'Your name and spelling', titleEs: 'Tu nombre y deletrearlo', level: 'A1', focus: 'My name is..., How do you spell it?, the English alphabet', role: 'a receptionist taking the student\'s name' },
      { id: 'how-are-you', title: 'How are you?', titleEs: '¿Cómo estás?', level: 'A1', focus: 'How are you?, I\'m fine/great/tired, thanks. And you?' },
      { id: 'where-from', title: 'Country and nationality', titleEs: 'País y nacionalidad', level: 'A1', focus: 'Where are you from?, I\'m from Mexico, I\'m Mexican, countries and nationalities' },
      { id: 'introduce-others', title: 'Introducing other people', titleEs: 'Presentar a otra persona', level: 'A1', focus: 'This is my friend..., He/She is..., Nice to meet you too', role: 'someone at a party meeting the student\'s friends' },
      { id: 'small-talk', title: 'Starting a conversation', titleEs: 'Iniciar una plática', level: 'A2', focus: 'Nice weather today!, Are you new here?, simple small talk', role: 'a stranger waiting at a bus stop' },
    ],
  },
  {
    id: 'personal-info', title: 'Personal information', titleEs: 'Información personal', emoji: '🪪', level: 'A1',
    keywords: 'age, birthday, address, phone number, email, forms, personal details',
    grammar: 'verb to be, present simple (live, work), numbers, have/has',
    subtopics: [
      { id: 'age-birthday', title: 'Age and birthday', titleEs: 'Edad y cumpleaños', level: 'A1', focus: 'How old are you?, I\'m 25, When is your birthday?, months' },
      { id: 'contact-details', title: 'Address, phone and email', titleEs: 'Dirección, teléfono y correo', level: 'A1', focus: 'What\'s your phone number/email/address?, saying numbers and "at", "dot"' },
      { id: 'filling-forms', title: 'Filling in a form', titleEs: 'Llenar un formulario', level: 'A1', focus: 'first name, surname, date of birth, nationality, address', role: 'a gym receptionist registering a new member' },
      { id: 'basic-likes', title: 'Basic likes', titleEs: 'Gustos básicos', level: 'A1', focus: 'I like..., I don\'t like..., Do you like...?' },
      { id: 'about-me', title: 'Talking about yourself', titleEs: 'Hablar de ti', level: 'A2', focus: 'connecting several facts about yourself: age, city, job, family, hobbies' },
    ],
  },
  {
    id: 'numbers-time', title: 'Numbers, time & dates', titleEs: 'Números, hora y fechas', emoji: '🕒', level: 'A1',
    keywords: 'numbers, prices, what time, days of the week, months, dates, schedules',
    grammar: 'prepositions of time in/on/at, What time...?, ordinal numbers',
    subtopics: [
      { id: 'numbers', title: 'Numbers', titleEs: 'Números', level: 'A1', focus: 'numbers 0–100 and hundreds, saying prices and quantities' },
      { id: 'telling-time', title: 'Telling the time', titleEs: 'Decir la hora', level: 'A1', focus: 'What time is it?, It\'s half past three, quarter to, o\'clock' },
      { id: 'days-months', title: 'Days, months and seasons', titleEs: 'Días, meses y estaciones', level: 'A1', focus: 'on Monday, in July, in summer, What day is today?' },
      { id: 'dates', title: 'Dates and ordinals', titleEs: 'Fechas y ordinales', level: 'A1–A2', focus: 'the 3rd of May, first, second, third, What\'s the date today?' },
      { id: 'schedules', title: 'Opening hours and schedules', titleEs: 'Horarios', level: 'A2', focus: 'What time does it open/close?, The class starts at 6', role: 'a person answering the phone at a museum' },
    ],
  },
  {
    id: 'family-friends', title: 'Family & friends', titleEs: 'Familia y amigos', emoji: '👨‍👩‍👧', level: 'A1',
    keywords: 'mother, father, brother, sister, kids, friends, pets, describing people, partner',
    grammar: 'have got/has got, possessive \'s, adjectives before nouns',
    subtopics: [
      { id: 'family-members', title: 'Family members', titleEs: 'Miembros de la familia', level: 'A1', focus: 'mother, brother, cousin, grandparents, Do you have any brothers or sisters?' },
      { id: 'appearance', title: 'Describing appearance', titleEs: 'Describir el físico', level: 'A1', focus: 'tall, short, long/short hair, blue/brown eyes, He has..., She is...' },
      { id: 'personality', title: 'Describing personality', titleEs: 'Describir la personalidad', level: 'A2', focus: 'friendly, funny, shy, kind, lazy, What is he like?' },
      { id: 'pets', title: 'Pets', titleEs: 'Mascotas', level: 'A1', focus: 'I have a dog, Its name is..., What pets do you have?' },
      { id: 'relationships', title: 'Relationships', titleEs: 'Relaciones', level: 'A2', focus: 'best friend, married, single, boyfriend/girlfriend, How did you meet?' },
    ],
  },
  {
    id: 'daily-routine', title: 'Daily routine', titleEs: 'Rutina diaria', emoji: '⏰', level: 'A1',
    keywords: 'wake up, breakfast, work, school, weekend, every day, housework, what I usually do',
    grammar: 'present simple (third person -s, do/does), adverbs of frequency, present continuous vs. present simple',
    subtopics: [
      { id: 'daily-activities', title: 'Daily activities', titleEs: 'Actividades diarias', level: 'A1', focus: 'get up, have breakfast, go to work, go to bed, What time do you...?' },
      { id: 'how-often', title: 'How often?', titleEs: '¿Qué tan seguido?', level: 'A1', focus: 'always, usually, sometimes, never, How often do you...?' },
      { id: 'weekends', title: 'Weekends', titleEs: 'Fines de semana', level: 'A1', focus: 'On Saturdays I..., What do you do on weekends?' },
      { id: 'housework', title: 'Housework', titleEs: 'Tareas de la casa', level: 'A2', focus: 'do the dishes, clean my room, do the laundry, make the bed' },
      { id: 'right-now', title: 'What are you doing now?', titleEs: '¿Qué estás haciendo ahora?', level: 'A1–A2', focus: 'present continuous: I\'m cooking right now, What are you doing?' },
    ],
  },
  {
    id: 'home', title: 'Home', titleEs: 'Casa y hogar', emoji: '🏠', level: 'A1',
    keywords: 'house, apartment, rooms, furniture, neighborhood, renting, moving',
    grammar: 'there is/there are, prepositions of place, some/any',
    subtopics: [
      { id: 'rooms', title: 'Rooms in a house', titleEs: 'Cuartos de la casa', level: 'A1', focus: 'kitchen, bedroom, bathroom, living room, How many bedrooms...?' },
      { id: 'furniture', title: 'Furniture and objects', titleEs: 'Muebles y objetos', level: 'A1', focus: 'sofa, bed, table, fridge, lamp, There is a... in my room' },
      { id: 'where-is-it', title: 'Where is it?', titleEs: '¿Dónde está?', level: 'A1', focus: 'on, under, next to, between, behind, in front of' },
      { id: 'my-neighborhood', title: 'Your home and neighborhood', titleEs: 'Tu casa y tu barrio', level: 'A1–A2', focus: 'There is a park near my house, It\'s quiet/noisy, describing your home' },
      { id: 'renting', title: 'Renting a place', titleEs: 'Rentar un lugar', level: 'A2', focus: 'How much is the rent?, Is it furnished?, Can I see it?', role: 'a landlord showing an apartment' },
    ],
  },
  {
    id: 'food-drink', title: 'Food & drink', titleEs: 'Comida y bebida', emoji: '🍔', level: 'A1',
    keywords: 'eating, cooking, restaurants, favorite food, breakfast, lunch, dinner, hungry, groceries, recipes',
    grammar: 'countable/uncountable nouns, some/any, how much/how many, would like, imperatives',
    subtopics: [
      { id: 'food-vocabulary', title: 'Food vocabulary', titleEs: 'Vocabulario de comida', level: 'A1', focus: 'fruit, vegetables, meat, drinks, What\'s your favorite food?' },
      { id: 'food-likes', title: 'Likes and preferences', titleEs: 'Gustos y preferencias', level: 'A1', focus: 'I love pizza, I prefer tea, I don\'t eat meat' },
      { id: 'restaurant', title: 'Ordering at a restaurant', titleEs: 'Pedir en un restaurante', level: 'A1', focus: 'I\'d like..., Can I have...?, How much is it?, Can I have the bill, please?', role: 'a friendly waiter at a casual restaurant with a simple menu' },
      { id: 'meals', title: 'Meals of the day', titleEs: 'Comidas del día', level: 'A1', focus: 'breakfast, lunch, dinner, snack, What do you have for breakfast?' },
      { id: 'shopping-list', title: 'Grocery shopping', titleEs: 'Hacer la lista del súper', level: 'A2', focus: 'a bottle of, a kilo of, a can of, some, any, How much/How many?', role: 'a roommate planning the grocery list' },
      { id: 'recipe', title: 'Explaining a recipe', titleEs: 'Explicar una receta', level: 'A2', focus: 'imperatives and sequence: First, cut the onions. Then... Finally...' },
    ],
  },
  {
    id: 'shopping', title: 'Shopping & clothes', titleEs: 'Compras y ropa', emoji: '🛍️', level: 'A1',
    keywords: 'buying things, clothes, stores, prices, money, sizes, colors, returns, mall',
    grammar: 'this/that/these/those, can for requests, comparatives (cheaper, bigger)',
    subtopics: [
      { id: 'clothes-colors', title: 'Clothes and colors', titleEs: 'Ropa y colores', level: 'A1', focus: 'shirt, jeans, shoes, jacket, red, black, What are you wearing?' },
      { id: 'stores', title: 'Types of stores', titleEs: 'Tiendas', level: 'A1', focus: 'bakery, pharmacy, supermarket, bookstore, Where can I buy...?' },
      { id: 'prices', title: 'Prices and money', titleEs: 'Precios y dinero', level: 'A1', focus: 'How much is it/are they?, It\'s $20, That\'s expensive/cheap', role: 'a market seller' },
      { id: 'sizes-trying-on', title: 'Sizes and trying on clothes', titleEs: 'Tallas y probarse ropa', level: 'A1–A2', focus: 'Can I try it on?, Do you have a smaller/bigger size?, It\'s too big', role: 'a shop assistant in a clothing store' },
      { id: 'paying', title: 'Paying', titleEs: 'Pagar', level: 'A2', focus: 'by card, in cash, receipt, bag, Do you take cards?', role: 'a cashier' },
      { id: 'returns', title: 'Returning or exchanging', titleEs: 'Devolver o cambiar algo', level: 'A2', focus: 'I\'d like to return this, It doesn\'t fit, Can I exchange it?', role: 'a customer service assistant' },
    ],
  },
  {
    id: 'town-directions', title: 'Town & directions', titleEs: 'La ciudad y direcciones', emoji: '🗺️', level: 'A1',
    keywords: 'city, places in town, getting lost, where is, streets, map, my city',
    grammar: 'imperatives, prepositions of place (across from, next to), there is/are',
    subtopics: [
      { id: 'places-in-town', title: 'Places in town', titleEs: 'Lugares de la ciudad', level: 'A1', focus: 'bank, park, museum, hospital, Is there a... near here?' },
      { id: 'asking-directions', title: 'Asking for directions', titleEs: 'Pedir direcciones', level: 'A1', focus: 'Where is...?, How do I get to...?, Is it far?', role: 'a helpful local person on the street; the student is a lost tourist' },
      { id: 'giving-directions', title: 'Giving directions', titleEs: 'Dar direcciones', level: 'A1–A2', focus: 'Turn left/right, Go straight, It\'s on the corner, across from', role: 'a lost tourist asking the student for help' },
      { id: 'my-city', title: 'Describing your city', titleEs: 'Describir tu ciudad', level: 'A2', focus: 'My city is big/busy/beautiful, There are many..., The best place is...' },
    ],
  },
  {
    id: 'travel', title: 'Transport & travel', titleEs: 'Transporte y viajes', emoji: '✈️', level: 'A2',
    keywords: 'bus, train, plane, airport, hotel, vacation, trip, tickets, traveling, tourism',
    grammar: 'going to, past simple, how long/how far',
    subtopics: [
      { id: 'transport', title: 'Means of transport', titleEs: 'Medios de transporte', level: 'A1', focus: 'by bus, by train, on foot, How do you get to work?' },
      { id: 'tickets', title: 'Buying tickets', titleEs: 'Comprar boletos', level: 'A2', focus: 'A one-way/return ticket to..., What time does it leave?, Which platform?', role: 'a ticket seller at a bus station' },
      { id: 'airport', title: 'At the airport', titleEs: 'En el aeropuerto', level: 'A2', focus: 'check-in, passport, boarding pass, gate, window or aisle seat', role: 'an airline check-in agent' },
      { id: 'hotel', title: 'At the hotel', titleEs: 'En el hotel', level: 'A2', focus: 'I have a reservation, What time is breakfast?, Is there Wi-Fi?', role: 'a hotel receptionist' },
      { id: 'vacation-plans', title: 'Planning a vacation', titleEs: 'Planear vacaciones', level: 'A2', focus: 'I\'m going to visit..., I\'m going to stay for a week' },
      { id: 'past-trip', title: 'Talking about a trip', titleEs: 'Contar un viaje', level: 'A2', focus: 'Last summer I went to..., It was amazing, We visited...' },
    ],
  },
  {
    id: 'free-time', title: 'Free time & hobbies', titleEs: 'Tiempo libre y pasatiempos', emoji: '🎮', level: 'A1',
    keywords: 'hobbies, sports, games, music, movies, series, reading, invitations, going out',
    grammar: 'like/love/hate + -ing, can/can\'t, play/go/do',
    subtopics: [
      { id: 'hobbies', title: 'Hobbies', titleEs: 'Pasatiempos', level: 'A1', focus: 'reading, gaming, cooking, drawing, What do you do in your free time?' },
      { id: 'sports', title: 'Sports', titleEs: 'Deportes', level: 'A1', focus: 'play soccer, go swimming, do yoga, Do you play any sports?' },
      { id: 'abilities', title: 'Abilities', titleEs: 'Habilidades', level: 'A1', focus: 'I can swim, I can\'t sing, Can you...?' },
      { id: 'music-movies', title: 'Music, movies and series', titleEs: 'Música, películas y series', level: 'A1–A2', focus: 'What kind of movies do you like?, My favorite band is..., I\'m watching...' },
      { id: 'invitations', title: 'Inviting and replying', titleEs: 'Invitar y aceptar o rechazar', level: 'A2', focus: 'Do you want to...?, Would you like to...?, Sure!, Sorry, I can\'t', role: 'a friend making weekend plans' },
    ],
  },
  {
    id: 'weather', title: 'Weather & seasons', titleEs: 'Clima y estaciones', emoji: '🌦️', level: 'A1',
    keywords: 'weather, hot, cold, rain, sun, seasons, forecast, climate',
    grammar: 'it\'s + adjective, going to for predictions',
    subtopics: [
      { id: 'whats-the-weather', title: 'What\'s the weather like?', titleEs: '¿Qué tiempo hace?', level: 'A1', focus: 'It\'s sunny/rainy/cloudy/cold/hot, What\'s the weather like today?' },
      { id: 'seasons', title: 'Seasons', titleEs: 'Estaciones del año', level: 'A1', focus: 'In winter it\'s cold, My favorite season is..., because...' },
      { id: 'forecast', title: 'Weather forecast', titleEs: 'Pronóstico', level: 'A2', focus: 'It\'s going to rain tomorrow, Take an umbrella', role: 'a TV weather presenter' },
    ],
  },
  {
    id: 'work-study', title: 'Work & studies', titleEs: 'Trabajo y estudios', emoji: '💼', level: 'A1–A2',
    keywords: 'job, work, office, boss, school, university, classes, homework, interview, career',
    grammar: 'present simple, can for skills, past simple for experience, a/an with jobs',
    subtopics: [
      { id: 'jobs', title: 'Jobs', titleEs: 'Profesiones', level: 'A1', focus: 'teacher, nurse, engineer, cook, She is a doctor' },
      { id: 'what-do-you-do', title: 'What do you do?', titleEs: '¿En qué trabajas?', level: 'A1', focus: 'What do you do?, I work in/at..., I\'m a student' },
      { id: 'school', title: 'School and subjects', titleEs: 'Escuela y materias', level: 'A1', focus: 'math, history, English, My favorite subject is..., I study...' },
      { id: 'workplace', title: 'At work', titleEs: 'Lugar de trabajo', level: 'A2', focus: 'office, boss, coworker, meeting, I work from 9 to 5', role: 'a new coworker on the first day' },
      { id: 'job-interview', title: 'Job interview', titleEs: 'Entrevista de trabajo', level: 'A2', focus: 'Tell me about yourself, I have experience in..., I\'m good at..., I can...', role: 'a kind interviewer for an entry-level job' },
      { id: 'simple-emails', title: 'Simple work messages', titleEs: 'Correos y mensajes sencillos', level: 'A2', focus: 'Dear..., Thank you for..., Best regards, short polite requests' },
    ],
  },
  {
    id: 'health', title: 'Health & body', titleEs: 'Salud y cuerpo', emoji: '🩺', level: 'A2',
    keywords: 'sick, doctor, headache, pain, body, medicine, pharmacy, tired, exercise, healthy',
    grammar: 'have + illness, should/shouldn\'t',
    subtopics: [
      { id: 'body-parts', title: 'Parts of the body', titleEs: 'Partes del cuerpo', level: 'A1', focus: 'head, arm, leg, stomach, back, My... hurts' },
      { id: 'whats-wrong', title: 'What\'s wrong?', titleEs: '¿Qué te pasa?', level: 'A1–A2', focus: 'I have a headache/cold/fever, I feel sick/tired' },
      { id: 'doctor', title: 'At the doctor', titleEs: 'En el doctor', level: 'A2', focus: 'What\'s the matter?, How long have you had it?, Take this twice a day', role: 'a kind family doctor' },
      { id: 'pharmacy', title: 'At the pharmacy', titleEs: 'En la farmacia', level: 'A2', focus: 'Do you have something for a cold?, How often should I take it?', role: 'a pharmacist' },
      { id: 'advice', title: 'Giving advice', titleEs: 'Dar consejos', level: 'A2', focus: 'You should rest, You shouldn\'t eat too much sugar, Why don\'t you...?' },
    ],
  },
  {
    id: 'past-experiences', title: 'Past experiences', titleEs: 'Experiencias pasadas', emoji: '📸', level: 'A2',
    keywords: 'yesterday, last weekend, when I was a child, stories, memories, what happened',
    grammar: 'past simple (regular and irregular), was/were, sequence connectors, intro to present perfect (ever/never)',
    subtopics: [
      { id: 'last-weekend', title: 'Last weekend', titleEs: '¿Qué hiciste el fin de semana?', level: 'A2', focus: 'What did you do last weekend?, I watched..., I went to...' },
      { id: 'childhood', title: 'Your childhood', titleEs: 'Tu infancia', level: 'A2', focus: 'When I was a child, I lived/played/liked...' },
      { id: 'short-story', title: 'Telling a short story', titleEs: 'Contar una historia corta', level: 'A2', focus: 'First... then... after that... finally..., past simple narration' },
      { id: 'have-you-ever', title: 'Have you ever...?', titleEs: '¿Alguna vez…?', level: 'A2', focus: 'Have you ever been to...?, I\'ve never..., Yes, I have' },
    ],
  },
  {
    id: 'future-plans', title: 'Plans & the future', titleEs: 'Planes y futuro', emoji: '🗓️', level: 'A2',
    keywords: 'plans, tomorrow, next week, goals, dreams, appointments, meeting friends later',
    grammar: 'going to, present continuous for arrangements, will for predictions',
    subtopics: [
      { id: 'weekend-plans', title: 'Weekend plans', titleEs: 'Planes del fin de semana', level: 'A2', focus: 'What are you going to do this weekend?, I\'m going to...' },
      { id: 'arrangements', title: 'Making arrangements', titleEs: 'Citas y acuerdos', level: 'A2', focus: 'I\'m meeting Ana at 6, Are you free on Friday?, Let\'s meet at...', role: 'a friend trying to find a time to meet' },
      { id: 'goals', title: 'Goals and wishes', titleEs: 'Metas y deseos', level: 'A2', focus: 'I want to..., I\'d like to..., One day I hope to...' },
      { id: 'predictions', title: 'Predictions', titleEs: 'Predicciones', level: 'A2', focus: 'I think it will..., In the future, people will...' },
    ],
  },
  {
    id: 'opinions', title: 'Opinions & comparisons', titleEs: 'Opiniones y comparaciones', emoji: '⚖️', level: 'A2',
    keywords: 'I think, opinion, better, worse, favorite, best, agree, compare',
    grammar: 'comparatives and superlatives, because, but',
    subtopics: [
      { id: 'giving-opinions', title: 'Giving your opinion', titleEs: 'Dar tu opinión', level: 'A2', focus: 'I think..., In my opinion..., because...' },
      { id: 'agreeing', title: 'Agreeing and disagreeing', titleEs: 'Estar de acuerdo o no', level: 'A2', focus: 'I agree, Me too, I don\'t think so, I\'m not sure' },
      { id: 'comparing', title: 'Comparing things', titleEs: 'Comparar cosas', level: 'A2', focus: 'Cats are quieter than dogs, more expensive than, as... as' },
      { id: 'best-worst', title: 'The best and the worst', titleEs: 'Lo mejor y lo peor', level: 'A2', focus: 'the best, the worst, the most beautiful, the biggest' },
    ],
  },
  {
    id: 'feelings', title: 'Feelings & emotions', titleEs: 'Sentimientos y emociones', emoji: '😊', level: 'A1–A2',
    keywords: 'happy, sad, tired, nervous, angry, bored, stressed, how I feel, mood',
    grammar: 'to be + adjective, because, -ed/-ing adjectives',
    subtopics: [
      { id: 'how-do-you-feel', title: 'How do you feel?', titleEs: '¿Cómo te sientes?', level: 'A1', focus: 'happy, sad, tired, nervous, bored, angry, I feel...' },
      { id: 'why', title: 'Explaining why', titleEs: '¿Por qué?', level: 'A2', focus: 'I\'m tired because I worked a lot, I\'m happy because...' },
      { id: 'reacting', title: 'Reacting to news', titleEs: 'Reaccionar', level: 'A2', focus: 'That\'s great!, Oh no, I\'m sorry!, Really?, Congratulations!' },
    ],
  },
  {
    id: 'celebrations', title: 'Celebrations', titleEs: 'Celebraciones', emoji: '🎉', level: 'A2',
    keywords: 'birthday, party, Christmas, holidays, Day of the Dead, New Year, gifts, festivals',
    grammar: 'past simple to tell what you did, going to for plans',
    subtopics: [
      { id: 'parties', title: 'Birthdays and parties', titleEs: 'Cumpleaños y fiestas', level: 'A1–A2', focus: 'Happy birthday!, Are you coming to my party?, I\'m having a party on...' },
      { id: 'holidays', title: 'Holidays and traditions', titleEs: 'Días festivos', level: 'A2', focus: 'Christmas, Day of the Dead, New Year, We usually eat/visit...' },
      { id: 'congratulating', title: 'Congratulating and thanking', titleEs: 'Felicitar y agradecer', level: 'A2', focus: 'Congratulations!, Thanks for the gift, You\'re welcome, Have fun!' },
    ],
  },
  {
    id: 'technology', title: 'Phone & technology', titleEs: 'Comunicación y tecnología', emoji: '📱', level: 'A2',
    keywords: 'phone, calls, messages, apps, social media, internet, computer, technical problems',
    grammar: 'can/could for requests, present continuous',
    subtopics: [
      { id: 'phone-calls', title: 'Phone calls', titleEs: 'Llamadas por teléfono', level: 'A2', focus: 'Hello, this is..., Can I speak to...?, Just a moment', role: 'a receptionist answering the phone at an office' },
      { id: 'messages', title: 'Leaving a message', titleEs: 'Dejar un recado', level: 'A2', focus: 'Can I leave a message?, Can you tell her I called?, Please call me back', role: 'a person answering a friend\'s phone' },
      { id: 'apps-social', title: 'Apps and social media', titleEs: 'Apps y redes sociales', level: 'A2', focus: 'I post photos on..., I use... every day, I follow...' },
      { id: 'tech-problems', title: 'Technical problems', titleEs: 'Problemas técnicos', level: 'A2', focus: 'My phone doesn\'t work, The Wi-Fi is slow, Can you help me?', role: 'a tech support assistant' },
    ],
  },
  {
    id: 'problems', title: 'Problems & emergencies', titleEs: 'Problemas y emergencias', emoji: '🆘', level: 'A2',
    keywords: 'help, lost something, complaint, accident, police, emergency, something went wrong',
    grammar: 'past simple, can/could, imperatives',
    subtopics: [
      { id: 'asking-help', title: 'Asking for help', titleEs: 'Pedir ayuda', level: 'A2', focus: 'Excuse me, can you help me?, Could you...?, I need help with...' },
      { id: 'lost-item', title: 'Losing something', titleEs: 'Perder algo', level: 'A2', focus: 'I lost my wallet/phone, When did you lose it?, It\'s black and small', role: 'a lost-and-found officer' },
      { id: 'complaining', title: 'Complaining politely', titleEs: 'Quejarse amablemente', level: 'A2', focus: 'Sorry, my soup is cold, There\'s a problem with..., Could you change it?', role: 'a hotel or restaurant manager' },
      { id: 'emergencies', title: 'Emergencies', titleEs: 'Emergencias', level: 'A2', focus: 'Call an ambulance!, Where\'s the police station?, Someone stole my bag', role: 'a police officer' },
    ],
  },
  {
    id: 'nature', title: 'Nature & animals', titleEs: 'Naturaleza y animales', emoji: '🌳', level: 'A1–A2',
    keywords: 'animals, beach, mountains, nature, environment, recycling, plants, zoo',
    grammar: 'there is/are, can for animal abilities, should for advice',
    subtopics: [
      { id: 'animals', title: 'Animals', titleEs: 'Animales', level: 'A1', focus: 'dog, elephant, bird, fish, What\'s your favorite animal?, It can...' },
      { id: 'landscapes', title: 'Landscapes', titleEs: 'Paisajes', level: 'A1–A2', focus: 'beach, mountain, river, forest, desert, I prefer the beach because...' },
      { id: 'environment', title: 'Caring for the planet', titleEs: 'Cuidar el planeta', level: 'A2', focus: 'recycle, save water, plastic, We should..., I try to...' },
    ],
  },
];

export function getCategory(id) {
  return CATEGORIES.find((c) => c.id === id) || null;
}

export function getSubtopic(categoryId, subtopicId) {
  return getCategory(categoryId)?.subtopics.find((s) => s.id === subtopicId) || null;
}

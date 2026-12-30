import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import heroes from 'dotaconstants/build/heroes.json' with { type: 'json' }

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? fallback : process.argv[index + 1]
}

function requireLocalDatabase() {
  const raw = process.env.DATABASE_URL
  if (!raw) {throw new Error('DATABASE_URL is required')}

  const database = new URL(raw)
  if (!['127.0.0.1', 'localhost'].includes(database.hostname)) {
    throw new Error(`Refusing to seed non-local database host: ${database.hostname}`)
  }
}

const rarities = ['common', 'uncommon', 'rare', 'mythical', 'legendary', 'immortal', 'arcana']

function heroItems(hero, position) {
  return Array.from({ length: 5 + (position % 4) }, (_, index) => ({
    defindex: hero.id * 1000 + index,
    image_inventory: '',
    market_hash_name: `${hero.localized_name} cosmetic ${index + 1}`,
    name: `${hero.localized_name} cosmetic ${index + 1}`,
    rarity: index === 0 ? rarities[position % rarities.length] : 'common',
  }))
}

requireLocalDatabase()

const username = option('username', 'maxid1337')
const heroId = Number(option('hero-id', '2'))
const roster = Object.values(heroes)
const mainHero = roster.find((hero) => hero.id === heroId)
if (!mainHero) {throw new Error('--hero-id must be the ID of a hero')}
const collection = [mainHero, ...roster.filter((hero) => hero !== mainHero).slice(0, 11)]

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
})
try {
  const existing = await prisma.user.findFirst({ where: { name: username }, select: { id: true } })
  if (existing) {await prisma.user.delete({ where: { id: existing.id } })}

  const user = await prisma.user.create({
    data: {
      displayName: username,
      image: '/images/hero/default.png',
      name: username,
    },
  })

  for (const [index, hero] of collection.entries()) {
    await prisma.cosmeticLoadout.create({
      data: {
        heroId: hero.id,
        heroName: hero.localized_name,
        items: heroItems(hero, index),
        matchId: `profile-nav-${hero.id}`,
        updatedAt: new Date(Date.now() - index * 60 * 60 * 1000),
        userId: user.id,
      },
    })
  }

  const matchHeroes = Array.from({ length: 25 }, (_, index) => collection[index % collection.length])
  const now = Date.now()

  for (const [index, hero] of matchHeroes.entries()) {
    const won = index < 6
    await prisma.matches.create({
      data: {
        created_at: new Date(now - index * 24 * 60 * 60 * 1000),
        dire_score: won ? 33 : 41,
        game_mode: index % 3 === 0 ? 23 : 22,
        hero_name: hero.name,
        is_doubledown: index === 0,
        is_party: index % 2 === 0,
        kda: { assists: 12 + index, deaths: 3 + (index % 4), kills: 8 + index },
        lobby_type: index % 3 === 0 ? 0 : 7,
        matchId: String(8_964_010_929n - BigInt(index)),
        myTeam: 'radiant',
        radiant_score: won ? 64 : 29,
        userId: user.id,
        won,
      },
    })
  }

  console.log(
    JSON.stringify({
      loadouts: collection.length,
      matches: matchHeroes.length,
      username: user.name,
    }),
  )
} finally {
  await prisma.$disconnect()
}

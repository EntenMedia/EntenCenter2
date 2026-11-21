package de.entencenter.app.data

import java.util.Locale

enum class GermanProviderCategory(val label: String) {
    ALL("Alle"),
    STREAMING("Streaming & Mediatheken"),
    PUBLIC_TV("Öffentlich-Rechtlich"),
    PRIVATE_TV("Private TV-Sender"),
    PAY_TV("Pay-TV")
}

data class GermanMediaProvider(
    val name: String,
    val category: GermanProviderCategory,
    val aliases: List<String> = emptyList()
)

object GermanMediaProviders {

    val allProviders: List<GermanMediaProvider> = listOf(
        // Streaming-Anbieter & Mediatheken in Deutschland
        GermanMediaProvider("Netflix", GermanProviderCategory.STREAMING, listOf("netflix")),
        GermanMediaProvider("Prime Video", GermanProviderCategory.STREAMING, listOf("prime video", "amazon prime", "amazon")),
        GermanMediaProvider("Disney+", GermanProviderCategory.STREAMING, listOf("disney+", "disney plus")),
        GermanMediaProvider("Paramount+", GermanProviderCategory.STREAMING, listOf("paramount+", "paramount plus", "paramount")),
        GermanMediaProvider("Apple TV+", GermanProviderCategory.STREAMING, listOf("apple tv+", "apple tv", "apple")),
        GermanMediaProvider("WOW", GermanProviderCategory.STREAMING, listOf("wow", "sky ticket", "sky x", "sky wow")),
        GermanMediaProvider("Max (HBO)", GermanProviderCategory.STREAMING, listOf("hbo max", "max", "hbo")),
        GermanMediaProvider("RTL+", GermanProviderCategory.STREAMING, listOf("rtl+", "rtl plus", "tvnow", "tv now")),
        GermanMediaProvider("Joyn", GermanProviderCategory.STREAMING, listOf("joyn", "joyn plus", "joyn+")),
        GermanMediaProvider("ARD Mediathek", GermanProviderCategory.STREAMING, listOf("ard mediathek", "ardmediathek")),
        GermanMediaProvider("ZDF Mediathek", GermanProviderCategory.STREAMING, listOf("zdf mediathek", "zdfmediathek", "zdf streaming")),
        GermanMediaProvider("ARTE Mediathek", GermanProviderCategory.STREAMING, listOf("arte mediathek", "arte.tv")),
        GermanMediaProvider("MagentaTV", GermanProviderCategory.STREAMING, listOf("magentatv", "magenta tv", "telekom")),
        GermanMediaProvider("Crunchyroll", GermanProviderCategory.STREAMING, listOf("crunchyroll", "wakanim")),
        GermanMediaProvider("Discovery+", GermanProviderCategory.STREAMING, listOf("discovery+", "discovery plus")),
        GermanMediaProvider("Freevee", GermanProviderCategory.STREAMING, listOf("freevee", "amazon freevee", "imdb tv")),
        GermanMediaProvider("Pluto TV", GermanProviderCategory.STREAMING, listOf("pluto tv", "pluto")),
        GermanMediaProvider("Rakuten TV", GermanProviderCategory.STREAMING, listOf("rakuten tv", "rakuten")),
        GermanMediaProvider("MUBI", GermanProviderCategory.STREAMING, listOf("mubi")),
        GermanMediaProvider("MGM+", GermanProviderCategory.STREAMING, listOf("mgm+", "mgm plus", "epix")),
        GermanMediaProvider("Canal+", GermanProviderCategory.STREAMING, listOf("canal+", "canal plus", "studiocanal")),
        GermanMediaProvider("DAZN", GermanProviderCategory.STREAMING, listOf("dazn")),
        GermanMediaProvider("YouTube", GermanProviderCategory.STREAMING, listOf("youtube", "youtube originals", "youtube premium")),

        // Öffentlich-rechtliche Fernsehsender in Deutschland
        GermanMediaProvider("Das Erste", GermanProviderCategory.PUBLIC_TV, listOf("das erste", "ard")),
        GermanMediaProvider("ZDF", GermanProviderCategory.PUBLIC_TV, listOf("zdf", "zweites deutsches fernsehen")),
        GermanMediaProvider("ZDFneo", GermanProviderCategory.PUBLIC_TV, listOf("zdfneo", "zdf neo")),
        GermanMediaProvider("ZDFinfo", GermanProviderCategory.PUBLIC_TV, listOf("zdfinfo", "zdf info")),
        GermanMediaProvider("3sat", GermanProviderCategory.PUBLIC_TV, listOf("3sat")),
        GermanMediaProvider("ARTE", GermanProviderCategory.PUBLIC_TV, listOf("arte")),
        GermanMediaProvider("ONE", GermanProviderCategory.PUBLIC_TV, listOf("one", "einsfestival")),
        GermanMediaProvider("KI.KA", GermanProviderCategory.PUBLIC_TV, listOf("ki.ka", "kika", "kinderkanal")),
        GermanMediaProvider("Phoenix", GermanProviderCategory.PUBLIC_TV, listOf("phoenix")),
        GermanMediaProvider("ARD-alpha", GermanProviderCategory.PUBLIC_TV, listOf("ard-alpha", "ard alpha", "br-alpha")),
        GermanMediaProvider("tagesschau24", GermanProviderCategory.PUBLIC_TV, listOf("tagesschau24")),
        GermanMediaProvider("WDR", GermanProviderCategory.PUBLIC_TV, listOf("wdr")),
        GermanMediaProvider("NDR", GermanProviderCategory.PUBLIC_TV, listOf("ndr")),
        GermanMediaProvider("BR", GermanProviderCategory.PUBLIC_TV, listOf("br", "bayerisches fernsehen", "br fernsehen")),
        GermanMediaProvider("MDR", GermanProviderCategory.PUBLIC_TV, listOf("mdr")),
        GermanMediaProvider("SWR", GermanProviderCategory.PUBLIC_TV, listOf("swr")),
        GermanMediaProvider("HR", GermanProviderCategory.PUBLIC_TV, listOf("hr", "hr-fernsehen", "hessischer rundfunk")),
        GermanMediaProvider("rbb", GermanProviderCategory.PUBLIC_TV, listOf("rbb", "rbb fernsehen")),
        GermanMediaProvider("SR", GermanProviderCategory.PUBLIC_TV, listOf("sr", "sr fernsehen")),

        // Private Free-TV-Sender in Deutschland
        GermanMediaProvider("ProSieben", GermanProviderCategory.PRIVATE_TV, listOf("prosieben", "pro7", "pro 7")),
        GermanMediaProvider("Sat.1", GermanProviderCategory.PRIVATE_TV, listOf("sat.1", "sat1", "sat 1")),
        GermanMediaProvider("Kabel Eins", GermanProviderCategory.PRIVATE_TV, listOf("kabel eins", "kabel 1", "kabel1")),
        GermanMediaProvider("Sixx", GermanProviderCategory.PRIVATE_TV, listOf("sixx")),
        GermanMediaProvider("ProSieben MAXX", GermanProviderCategory.PRIVATE_TV, listOf("prosieben maxx", "pro7 maxx")),
        GermanMediaProvider("SAT.1 Gold", GermanProviderCategory.PRIVATE_TV, listOf("sat.1 gold", "sat1 gold")),
        GermanMediaProvider("Kabel Eins Doku", GermanProviderCategory.PRIVATE_TV, listOf("kabel eins doku", "kabel 1 doku")),
        GermanMediaProvider("RTL", GermanProviderCategory.PRIVATE_TV, listOf("rtl", "rtl television")),
        GermanMediaProvider("VOX", GermanProviderCategory.PRIVATE_TV, listOf("vox")),
        GermanMediaProvider("RTLZWEI", GermanProviderCategory.PRIVATE_TV, listOf("rtlzwei", "rtl2", "rtl ii", "rtl zwei")),
        GermanMediaProvider("NITRO", GermanProviderCategory.PRIVATE_TV, listOf("nitro", "rtl nitro")),
        GermanMediaProvider("SUPER RTL", GermanProviderCategory.PRIVATE_TV, listOf("super rtl", "toggo")),
        GermanMediaProvider("RTLup", GermanProviderCategory.PRIVATE_TV, listOf("rtlup", "rtl up", "rtlplus")),
        GermanMediaProvider("VOXup", GermanProviderCategory.PRIVATE_TV, listOf("voxup", "vox up")),
        GermanMediaProvider("DMAX", GermanProviderCategory.PRIVATE_TV, listOf("dmax")),
        GermanMediaProvider("TLC", GermanProviderCategory.PRIVATE_TV, listOf("tlc")),
        GermanMediaProvider("Tele 5", GermanProviderCategory.PRIVATE_TV, listOf("tele 5", "tele5")),
        GermanMediaProvider("Comedy Central", GermanProviderCategory.PRIVATE_TV, listOf("comedy central")),
        GermanMediaProvider("Disney Channel", GermanProviderCategory.PRIVATE_TV, listOf("disney channel")),
        GermanMediaProvider("Nickelodeon", GermanProviderCategory.PRIVATE_TV, listOf("nickelodeon", "nick")),
        GermanMediaProvider("HGTV", GermanProviderCategory.PRIVATE_TV, listOf("hgtv", "home & garden tv")),
        GermanMediaProvider("WELT", GermanProviderCategory.PRIVATE_TV, listOf("welt", "n24")),
        GermanMediaProvider("ntv", GermanProviderCategory.PRIVATE_TV, listOf("n-tv", "ntv")),
        GermanMediaProvider("ServusTV", GermanProviderCategory.PRIVATE_TV, listOf("servustv", "servus tv")),
        GermanMediaProvider("MTV", GermanProviderCategory.PRIVATE_TV, listOf("mtv")),
        GermanMediaProvider("Eurosport 1", GermanProviderCategory.PRIVATE_TV, listOf("eurosport", "eurosport 1")),
        GermanMediaProvider("Sport1", GermanProviderCategory.PRIVATE_TV, listOf("sport1")),
        GermanMediaProvider("Bibel TV", GermanProviderCategory.PRIVATE_TV, listOf("bibel tv")),

        // Pay-TV-Sender in Deutschland
        GermanMediaProvider("Sky Atlantic", GermanProviderCategory.PAY_TV, listOf("sky atlantic")),
        GermanMediaProvider("Sky One", GermanProviderCategory.PAY_TV, listOf("sky one", "sky 1")),
        GermanMediaProvider("Sky Krimi", GermanProviderCategory.PAY_TV, listOf("sky krimi")),
        GermanMediaProvider("Sky Crime", GermanProviderCategory.PAY_TV, listOf("sky crime")),
        GermanMediaProvider("Sky Documentaries", GermanProviderCategory.PAY_TV, listOf("sky documentaries")),
        GermanMediaProvider("Sky Showcase", GermanProviderCategory.PAY_TV, listOf("sky showcase")),
        GermanMediaProvider("Sky Replay", GermanProviderCategory.PAY_TV, listOf("sky replay")),
        GermanMediaProvider("Warner TV Serie", GermanProviderCategory.PAY_TV, listOf("warner tv serie", "tnt serie")),
        GermanMediaProvider("Warner TV Comedy", GermanProviderCategory.PAY_TV, listOf("warner tv comedy", "tnt comedy")),
        GermanMediaProvider("Warner TV Film", GermanProviderCategory.PAY_TV, listOf("warner tv film", "tnt film")),
        GermanMediaProvider("13th Street", GermanProviderCategory.PAY_TV, listOf("13th street")),
        GermanMediaProvider("SYFY", GermanProviderCategory.PAY_TV, listOf("syfy")),
        GermanMediaProvider("Universal TV", GermanProviderCategory.PAY_TV, listOf("universal tv")),
        GermanMediaProvider("AXN Black", GermanProviderCategory.PAY_TV, listOf("axn black", "axn")),
        GermanMediaProvider("AXN White", GermanProviderCategory.PAY_TV, listOf("axn white", "sony channel")),
        GermanMediaProvider("Crime + Investigation", GermanProviderCategory.PAY_TV, listOf("crime + investigation", "crime and investigation")),
        GermanMediaProvider("Romance TV", GermanProviderCategory.PAY_TV, listOf("romance tv")),
        GermanMediaProvider("Heimatkanal", GermanProviderCategory.PAY_TV, listOf("heimatkanal")),
        GermanMediaProvider("History", GermanProviderCategory.PAY_TV, listOf("history", "history channel")),
        GermanMediaProvider("National Geographic", GermanProviderCategory.PAY_TV, listOf("national geographic")),
        GermanMediaProvider("Geo Television", GermanProviderCategory.PAY_TV, listOf("geo television")),
        GermanMediaProvider("Discovery Channel", GermanProviderCategory.PAY_TV, listOf("discovery channel")),
        GermanMediaProvider("Silverline", GermanProviderCategory.PAY_TV, listOf("silverline")),
        GermanMediaProvider("KinoweltTV", GermanProviderCategory.PAY_TV, listOf("kinowelt"))
    )

    private val categoryByProviderName: Map<String, GermanProviderCategory> =
        allProviders.associate { it.name.lowercase(Locale.ROOT) to it.category }

    fun categoryForProvider(providerName: String): GermanProviderCategory {
        val key = providerName.trim().lowercase(Locale.ROOT)
        return categoryByProviderName[key] ?: GermanProviderCategory.STREAMING
    }

    fun providersForCategory(
        category: GermanProviderCategory,
        extraProviders: List<String> = emptyList()
    ): List<String> {
        val base = if (category == GermanProviderCategory.ALL) {
            allProviders.map { it.name }
        } else {
            allProviders.filter { it.category == category }.map { it.name }
        }
        val knownLower = allProviders.map { it.name.lowercase(Locale.ROOT) }.toHashSet()
        val extras = if (category == GermanProviderCategory.ALL) {
            extraProviders.filter { it.isNotBlank() && !knownLower.contains(it.trim().lowercase(Locale.ROOT)) }
                .distinct()
                .sorted()
        } else {
            emptyList()
        }
        return base + extras
    }

    /**
     * Checks whether a TVMaze global webChannel is offered directly in the German market.
     */
    fun isKnownGermanMarketWebChannel(networkName: String?): Boolean {
        val n = networkName.orEmpty().trim().lowercase(Locale.ROOT)
        if (n.isEmpty()) return false
        return listOf(
            "netflix",
            "amazon",
            "prime video",
            "disney+",
            "disney plus",
            "paramount+",
            "paramount plus",
            "apple tv",
            "hbo",
            "max",
            "wow",
            "sky",
            "rtl+",
            "tvnow",
            "joyn",
            "ard mediathek",
            "zdf mediathek",
            "zdfmediathek",
            "zdf streaming",
            "arte",
            "magentatv",
            "magenta tv",
            "crunchyroll",
            "discovery+",
            "discovery plus",
            "freevee",
            "pluto tv",
            "rakuten",
            "mubi",
            "mgm+",
            "canal+",
            "dazn",
            "hulu" // Hulu originals launch in DE on Disney+
        ).any { n.contains(it) }
    }

    /**
     * Maps raw TVMaze network/webChannel strings to accurate German streaming services and TV stations.
     */
    fun mapNetworkToProviderDe(
        networkName: String?,
        isWebChannel: Boolean = false,
        countryCode: String? = null
    ): String {
        val raw = networkName.orEmpty().trim()
        val n = raw.lowercase(Locale.ROOT)
        if (n.isEmpty()) return if (isWebChannel) "Streaming DE" else "TV Deutschland"

        return when {
            // Specific sub-brands and Mediatheken MUST be checked before parent brands!
            n.contains("zdf mediathek") || n.contains("zdfmediathek") || n.contains("zdf streaming") -> "ZDF Mediathek"
            n.contains("zdfneo") || n.contains("zdf neo") -> "ZDFneo"
            n.contains("zdfinfo") || n.contains("zdf info") -> "ZDFinfo"
            n.contains("zdftivi") -> "ZDF Mediathek"
            n == "zdf" || n.contains("zweites deutsches fernsehen") -> if (isWebChannel) "ZDF Mediathek" else "ZDF"

            n.contains("ard mediathek") || n.contains("ardmediathek") -> "ARD Mediathek"
            n.contains("ard-alpha") || n.contains("ard alpha") || n.contains("br-alpha") -> "ARD-alpha"
            n.contains("tagesschau24") -> "tagesschau24"
            n == "das erste" || n == "ard" -> if (isWebChannel) "ARD Mediathek" else "Das Erste"

            n.contains("arte mediathek") || n.contains("arte.tv") -> "ARTE Mediathek"
            n == "arte" || n.contains("arte ") -> if (isWebChannel) "ARTE Mediathek" else "ARTE"

            n.contains("prosieben maxx") || n.contains("pro7 maxx") -> "ProSieben MAXX"
            n.contains("prosieben") || n.contains("pro7") || n.contains("pro 7") -> "ProSieben"

            n.contains("sat.1 gold") || n.contains("sat1 gold") -> "SAT.1 Gold"
            n.contains("sat.1") || n.contains("sat1") || n.contains("sat 1") -> "Sat.1"

            n.contains("kabel eins doku") || n.contains("kabel 1 doku") -> "Kabel Eins Doku"
            n.contains("kabel eins") || n.contains("kabel 1") || n.contains("kabel1") -> "Kabel Eins"
            n.contains("sixx") -> "Sixx"
            n.contains("joyn") -> "Joyn"

            n.contains("rtl+") || n.contains("rtl plus") || n.contains("tvnow") || n.contains("tv now") -> "RTL+"
            n.contains("rtlzwei") || n.contains("rtl2") || n.contains("rtl ii") || n.contains("rtl zwei") -> "RTLZWEI"
            n.contains("super rtl") || n.contains("toggo") -> "SUPER RTL"
            n.contains("nitro") -> "NITRO"
            n.contains("rtlup") || n.contains("rtl up") || n.contains("rtlplus") -> "RTLup"
            n.contains("voxup") || n.contains("vox up") -> "VOXup"
            n == "vox" -> "VOX"
            n == "rtl" || n.contains("rtl television") -> if (isWebChannel) "RTL+" else "RTL"

            n.contains("paramount") -> "Paramount+"
            n.contains("netflix") -> "Netflix"
            n.contains("freevee") || n.contains("imdb tv") -> "Freevee"
            n.contains("amazon") || n.contains("prime") -> "Prime Video"
            n.contains("disney channel") -> "Disney Channel"
            n.contains("disney") || n == "hulu" -> "Disney+"
            n.contains("apple") -> "Apple TV+"
            n.contains("magentatv") || n.contains("magenta tv") || n.contains("telekom") -> "MagentaTV"
            n.contains("crunchyroll") || n.contains("wakanim") -> "Crunchyroll"
            n.contains("discovery+") || n.contains("discovery plus") -> "Discovery+"
            n.contains("discovery channel") -> "Discovery Channel"
            n.contains("pluto") -> "Pluto TV"
            n.contains("rakuten") -> "Rakuten TV"
            n.contains("mubi") -> "MUBI"
            n.contains("mgm") || n.contains("epix") -> "MGM+"
            n.contains("canal+") || n.contains("canal plus") -> "Canal+"
            n.contains("dazn") -> "DAZN"
            n.contains("youtube") -> "YouTube"

            n.contains("sky atlantic") -> "Sky Atlantic"
            n.contains("sky one") || n.contains("sky 1") -> "Sky One"
            n.contains("sky krimi") -> "Sky Krimi"
            n.contains("sky crime") -> "Sky Crime"
            n.contains("sky documentaries") -> "Sky Documentaries"
            n.contains("sky showcase") -> "Sky Showcase"
            n.contains("sky replay") -> "Sky Replay"
            n.contains("wow") || n.contains("sky ticket") || n.contains("sky") -> "WOW"
            n.contains("hbo") || n == "max" || n.contains("hbo max") -> "Max (HBO)"

            n.contains("warner tv serie") || n.contains("tnt serie") -> "Warner TV Serie"
            n.contains("warner tv comedy") || n.contains("tnt comedy") -> "Warner TV Comedy"
            n.contains("warner tv film") || n.contains("tnt film") -> "Warner TV Film"
            n.contains("13th street") -> "13th Street"
            n.contains("syfy") -> "SYFY"
            n.contains("universal tv") -> "Universal TV"
            n.contains("axn white") || n.contains("sony channel") -> "AXN White"
            n.contains("axn") -> "AXN Black"
            n.contains("crime + investigation") || n.contains("crime and investigation") -> "Crime + Investigation"
            n.contains("romance tv") -> "Romance TV"
            n.contains("heimatkanal") -> "Heimatkanal"
            n.contains("history") -> "History"
            n.contains("national geographic") -> "National Geographic"
            n.contains("geo television") -> "Geo Television"
            n.contains("silverline") -> "Silverline"
            n.contains("kinowelt") -> "KinoweltTV"

            n == "3sat" -> "3sat"
            n == "one" || n.contains("einsfestival") -> "ONE"
            n.contains("kika") || n.contains("ki.ka") -> "KI.KA"
            n.contains("phoenix") -> "Phoenix"
            n == "wdr" || n.startsWith("wdr ") -> "WDR"
            n == "ndr" || n.startsWith("ndr ") -> "NDR"
            n == "br" || n.contains("bayerisches fernsehen") -> "BR"
            n == "mdr" || n.startsWith("mdr ") -> "MDR"
            n == "swr" || n.startsWith("swr ") -> "SWR"
            n == "hr" || n.contains("hr-fernsehen") -> "HR"
            n == "rbb" || n.startsWith("rbb ") -> "rbb"
            n == "sr" || n.startsWith("sr ") -> "SR"

            n == "dmax" -> "DMAX"
            n == "tlc" -> "TLC"
            n.contains("tele 5") || n == "tele5" -> "Tele 5"
            n.contains("comedy central") -> "Comedy Central"
            n.contains("nickelodeon") || n == "nick" -> "Nickelodeon"
            n.contains("hgtv") -> "HGTV"
            n == "welt" || n == "n24" -> "WELT"
            n == "n-tv" || n == "ntv" -> "ntv"
            n.contains("servustv") || n.contains("servus tv") -> "ServusTV"
            n == "mtv" -> "MTV"
            n.contains("eurosport") -> "Eurosport 1"
            n.contains("sport1") -> "Sport1"
            n.contains("bibel tv") -> "Bibel TV"

            countryCode.equals("DE", ignoreCase = true) -> raw
            else -> raw
        }
    }
}

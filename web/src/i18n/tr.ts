import type { Dictionary } from "./en";

/** Turkish UI copy — informal "sen" register throughout, written naturally. */
export const tr: Dictionary = {
  brand: "Wrapped",
  brandTagline: "Uygulamalarının özeti, Spotify Wrapped tadında.",
  languageLabel: "Dil",
  loading: "Yükleniyor…",
  retry: "Tekrar dene",
  close: "Kapat",
  home: "Ana sayfa",

  landingHeroTitle: "Senin yılın, paketlendi.",
  landingHeroBody:
    "Dışa aktardığın verileri dokunup ilerleyebileceğin 9:16'lık bir hikâyeye dönüştür — aynı rakamlar üç farklı görsel temada: Bildirimler, Wrapped ve Pasaport.",
  privacyTitle: "Tasarım gereği gizli",
  privacyBody: "Verilerin cihazından asla ayrılmaz — her şey tarayıcında çalışır; yükleme yok, analiz yok.",
  privacyDetail:
    "Dışa aktardığın dosyalar yalnızca yerelde işlenir, ham dosyalar hiç kaydedilmez; yalnızca bitmiş istatistikler bu tarayıcının depolama alanında tutulur ve istediğin an aşağıdan silebilirsin.",
  demoCta: "Demoyu izle",
  createCta: "Kendi Wrapped'ını oluştur",
  viewMineCta: "Wrapped'ımı izle",
  platformsTitle: "Desteklenen platformlar",
  platformsNote: "Her platform isteğe bağlı — eklemediklerin otomatik atlanır. GitHub, yerel CLI sürümünde kalmaya devam ediyor.",
  platformWhatsApp: "WhatsApp sohbetleri, çıkartmalar ve GIF'ler",
  platformInstagram: "Instagram mesajları, beğeniler ve etkinlik",
  platformReddit: "Reddit gönderileri, yorumlar ve oylar",
  platformGoogle: "Google / YouTube geçmişi ve aramaları",
  platformSteam: "Steam satın alımları",
  guideLink: "Veri nasıl dışa aktarılır?",
  repoLink: "Projeyi GitHub'da görüntüle",
  landingGuideCta: "Verilerin henüz yok mu? Nasıl alacağına bak",
  howDoIGetThis: "Bunu nasıl alırım?",

  guideTitle: "Verilerini nasıl alırsın?",
  guideSubtitle:
    "Her şey platformun kendisinde olur — Wrapped, dışa aktarımları yalnızca sonrasında okur ve bunu tamamen tarayıcında yapar. Hiçbir şeyi açmana gerek yok: dosyaları olduğu gibi sihirbaza bırak.",
  guideRequestFirstTitle: "Bunları önce iste — zaman alıyor",
  guideRequestFirstBody:
    "Instagram, Google ve Reddit, indirmeyi senin için hazırlar ve sonra gönderir (birkaç dakikadan günlere — Reddit yaklaşık 30 günü bulabilir). Bu istekleri şimdi başlat; aşağıdaki WhatsApp ve Steam anında olur, onları istediğin zaman yaparsın.",
  guideBackToWizard: "Sihirbaza geri dön",
  guideBackHome: "Ana sayfaya dön",
  guideHaveFilesCta: "Dosyalarım hazır — Wrapped'ımı oluştur",
  guideContents: "Bu sayfadaki platformlar",
  guideWhatYouGet: "Bununla ne elde edersin?",
  guideHowLong: "Ne kadar sürer",
  guideDropTitle: "Siteye ne bırakacaksın",
  guidePitfallsTitle: "Sık yapılan hatalar",
  guideOfficialLink: "Resmî dışa aktarma sayfasını aç",
  guideTechnicalLink: "Tam teknik kılavuz (CLI)",
  guideShowSteps: "Adımları göster",
  guideHideSteps: "Adımları gizle",
  guideRecommended: "ÖNERİLEN",
  guideOptional: "İSTEĞE BAĞLI",

  guideWhatsappName: "WhatsApp",
  guideWhatsappUnlocks:
    "Mesaj sayıları, aktif saatler ve seriler, en çok kullanılan kelimeler ve emojiler — “Medyayı ekle”yi seçersen en çok gönderdiğin çıkartmalar ve GIF'ler de dahil.",
  guideWhatsappTime: "Anında — sohbet başına birkaç dokunma",
  guideWhatsappTimeDetail: "İstek yok, bekleme yok: ZIP telefonunda hemen oluşur.",
  guideWhatsappStep1Title: "Bir sohbet aç",
  guideWhatsappStep1Body:
    "Dâhil etmek istediğin sohbeti ya da grubu aç. WhatsApp her seferinde tek bir sohbeti dışa aktarır; Wrapped'ına almak istediğin her sohbet için bunu tekrarlarsın.",
  guideWhatsappStep2Title: "Dışa aktarma menüsünü aç",
  guideWhatsappStep2Body:
    "Android: ⋮ menüsüne dokun → Diğer → Sohbeti dışa aktar. iPhone (iOS): üstteki kişi ya da grup adına dokun → Sohbeti dışa aktar.",
  guideWhatsappStep3Title: "“Medyayı ekle”yi seç",
  guideWhatsappStep3Body:
    "“Medyayı ekle”, gönderdiğin çıkartmaları da sayar. “Medyasız” daha küçük bir ZIP verir — mesaj sayıları, saatler, seriler, kelimeler ve emojiler yine de çalışır.",
  guideWhatsappStep4Title: "ZIP'leri sihirbaza bırak",
  guideWhatsappStep4Body:
    "Dışa aktardığın her sohbet ZIP'ini kaydedip sihirbazın Dosyalar adımına bırak. İngilizce ve Türkçe dışa aktarımlar, 12 saatlik ya da 24 saatlik saat biçiminde de desteklenir.",
  guideWhatsappDrop:
    "Her sohbet ZIP'ini olduğu gibi bırak — açmana gerek yok. Dâhil etmek istediğin her sohbeti dışa aktar (sohbet başına bir ZIP) ve çıkartmalarının sayılmasını istiyorsan “Medyayı ekle”yi seç.",
  guideWhatsappPitfall1: "“Medyasız” seçersen gönderdiğin çıkartmalar sayılamaz — çıkartma slaytları için “Medyayı ekle”yi seç.",
  guideWhatsappPitfall2: "Bir dışa aktarım yalnızca tek bir sohbeti ya da grubu kapsar; dâhil etmek istediğin her konuşma için tekrarla.",
  guideWhatsappPitfall3: "Bir sohbeti dışa aktarmadan önce temizlemek ya da silmek, o geçmişi dışa aktarımın dışarıda bırakır — önce dışa aktar, sonra ortalığı topla.",

  guideInstagramName: "Instagram",
  guideInstagramUnlocks:
    "Mesaj sayıları ve zamanlaması, beğenilerin, yorumların ve hikâye etkileşimlerin, takipçi/takip edilen sayıları — dâhil edersen arama ve yükleme sayıları da.",
  guideInstagramTime: "Genelde dakikalardan birkaç saate — iki günü bulabilir",
  guideInstagramTimeDetail:
    "Meta indirmeyi senin için hazırlar, sonra sana haber verir (ve bir bağlantıyı e-postayla gönderir). Bunu önce iste, anında olanları yaparken hazır olsun.",
  guideInstagramStep1Title: "Hesaplar Merkezi'ni aç",
  guideInstagramStep1Body:
    "Instagram'da: Ayarlar → Hesaplar Merkezi → Bilgilerin ve izinlerin → Bilgilerini indir.",
  guideInstagramStep2Title: "Yeni bir indirme başlat",
  guideInstagramStep2Body:
    "“Bilgileri indir ya da aktar”a dokun → Instagram hesabını seç → “Bilgilerinin bir kısmı”.",
  guideInstagramStep3Title: "Wrapped'ın okuduklarını işaretle",
  guideInstagramStep3Body:
    "Mesajlar, Beğeniler, Yorumlar, Hikâye etkileşimleri ve Takipçiler ile takip edilenler. İsteğe bağlı ekler: Son aramalar ve kendi yükleme sayıların için Gönderiler / Hikâyeler / Reels.",
  guideInstagramStep4Title: "Tarih aralığını ve JSON'u seç",
  guideInstagramStep4Body:
    "Hedef yılını kapsayan bir tarih aralığı (ya da Tüm zamanlar) ve Biçim: JSON seç. HTML de çalışır ama JSON daha hızlı ve temizdir.",
  guideInstagramDrop:
    "Meta'nın “Bilgilerini indir” ZIP'ini olduğu gibi bırak — açmana gerek yok. JSON ve HTML dışa aktarımları, İngilizce ya da Türkçe, otomatik olarak tanınır.",
  guideInstagramPitfall1: "İndirme bağlantısının süresi birkaç gün sonra dolar — Meta hazır olduğunu söyleyince ZIP'i vakit kaybetmeden indir, süresi dolmadan.",
  guideInstagramPitfall2: "Hedef yılını kapsamayan bir tarih aralığı o slaytları boş bırakır — istediğin yılı kapsa (ya da Tüm zamanları seç).",
  guideInstagramPitfall3: "Atlanan kategoriler, atlanan slaytlar demektir — Wrapped'ın okuduğu temel kategoriler Mesajlar ve Beğeniler'dir.",

  guideRedditName: "Reddit",
  guideRedditUnlocks:
    "Yorum ve gönderi sayıları, yorumlarındaki en çok kullanılan kelimeler ve emojiler, upvote/downvote kalıpların, alt dizi sayıları ve sohbet sayıları.",
  guideRedditTime: "Yaklaşık 30 günü bulabilir",
  guideRedditTimeDetail: "Bunların en yavaşı bu istek — WhatsApp ya da Steam'i dışa aktarmadan bile önce gönder.",
  guideRedditStep1Title: "Veri isteği sayfasını aç",
  guideRedditStep1Body:
    "reddit.com/settings/data-request adresini aç (aşağıda resmî bağlantı var), paketlemek istediğin hesapla giriş yapmış olarak.",
  guideRedditStep2Title: "Verilerini iste",
  guideRedditStep2Body:
    "GDPR / genel veri isteğini tüm tarih aralığı için gönder — en azından paketlediğin yılı kapsasın.",
  guideRedditStep3Title: "Bekle, sonra ZIP'i indir",
  guideRedditStep3Body:
    "Reddit; yorumlar, gönderiler, oylar, sohbetler, abonelikler ve kaydedilen gönderileri içeren CSV'lerden oluşan bir ZIP hazırlar ve indirilmeye hazır olduğunda sana haber verir.",
  guideRedditDrop:
    "GDPR ZIP'ini olduğu gibi bırak — sihirbaz içindeki CSV'leri okur, hiçbir şeyi açmana ya da ayıklamana gerek yok.",
  guideRedditPitfall1: "Yaklaşık 30 günü bulabilir — bu isteği son dakikaya bırakma.",
  guideRedditPitfall2: "Sihirbazda seçeceğin yılı kapsasın diye tüm tarih aralığını (ya da en azından hedef yılını) iste.",
  guideRedditPitfall3: "Bir istek yalnızca giriş yaptığın hesabı kapsar — doğru hesapla giriş yaptığını kontrol et.",

  guideGoogleName: "Google / YouTube",
  guideGoogleUnlocks:
    "YouTube izleme geçmişin ve YouTube Music şarkıları ile sanatçıların, arama sayıları, Play Store uygulama açılışları — Fotoğraflar sidecar'larını dâhil edersen fotoğraf/video yakalama sayıları da.",
  guideGoogleTime: "Boyuta göre saatlerden günlere",
  guideGoogleTimeDetail:
    "Google arşivi arka planda hazırlar ve hazır olduğunda e-postayla haber verir — Instagram ve Reddit'in yanında erken iste.",
  guideGoogleStep1Title: "Takeout'u aç ve tümünün işaretini kaldır",
  guideGoogleStep1Body:
    "takeout.google.com adresini aç ve “Tümünün işaretini kaldır”a tıkla; böylece yalnızca Wrapped'ın gerçekten okuduğu şeyleri paketlersin.",
  guideGoogleStep2Title: "YouTube ve YouTube Music'i etkinleştir",
  guideGoogleStep2Body:
    "“YouTube ve YouTube Music”i işaretle → “Dâhil edilen tüm YouTube verileri” → geçmişi ve yorumları tut, arşiv minicik kalsın diye videoların işaretini kaldır.",
  guideGoogleStep3Title: "Etkinliğim'i JSON ile etkinleştir",
  guideGoogleStep3Body:
    "“Etkinliğim”i işaretle → “Birden çok biçim” → JSON önerilir (HTML de çalışır). Etkinliğim'in içinde Arama, Google Play Store ve YouTube'u tut.",
  guideGoogleStep4Title: "Google Fotoğraflar isteğe bağlıdır",
  guideGoogleStep4Body:
    "Fotoğraflar yalnızca fotoğraf istatistikleri için gerekir ve yalnızca .json sidecar'ları okunur — fotoğraf ve video dosyalarının kendisi asla kullanılmaz. Atlamak ya da ZIP'i küçük tutmak için Fotoğraflar'ın işaretini kaldır.",
  guideGoogleStep5Title: "Dışa aktarmayı oluştur ve indir",
  guideGoogleStep5Body:
    "Sihirbazda ilerle, Google'ın e-postasını bekle, sonra ZIP(ler)i indir. Takeout birkaç ZIP'e böldüyse tüm parçaları sihirbaza bırak.",
  guideGoogleDrop:
    "Takeout ZIP(ler)ini olduğu gibi bırak — birkaç ZIP'e bölündüyse yalnızca ilkini değil, hepsini bırak. Fotoğraflar için sihirbaz yalnızca içindeki .json sidecar'larını okur.",
  guideGooglePitfall1:
    "Fotoğraflar'ın gerçek medya dosyalarını dâhil etmek ZIP'i gigabaytlık yapabilir — yalnızca .json sidecar'ları okunur, Fotoğraflar istatistiklerini istemiyorsan Fotoğraflar'ın işaretini kaldır.",
  guideGooglePitfall2:
    "YouTube'un altındaki “geçmiş”i ya da Etkinliğim'in altındaki Arama / Play Store'u unuttun mu? O slaytlar boş kalır — dışa aktarmayı oluşturmadan önce işaretle.",
  guideGooglePitfall3: "Büyük Takeout'lar birkaç ZIP olarak gelir — yılının hiçbir parçası eksik kalmasın diye hepsini indirip bırak.",

  guideSteamName: "Steam",
  guideSteamUnlocks:
    "Yılın satın almaların, hediye satın almaların ve iade işlemlerin — tarihler, oyunlar ve DLC'ler ile fiyatlar. Ödeme ayrıntıların asla değil.",
  guideSteamTime: "Anında — yaklaşık bir dakika",
  guideSteamTimeDetail: "İstek yok, e-posta yok, bekleme yok: satın alma geçmişin zaten sayfada — yalnızca kopyalaman yeter.",
  guideSteamStep1Title: "Satın alma geçmişini aç",
  guideSteamStep1Body: "Steam'i aç (masaüstü uygulaması ya da web) → kullanıcı adına tıkla → Hesap ayrıntıları → Satın alma geçmişini görüntüle.",
  guideSteamStep2Title: "Her şey yüklenene kadar kaydır",
  guideSteamStep2Body: "Hedef yılının tüm satın almaları yüklenene kadar aşağı kaydır — Steam daha fazlasını yalnızca kaydırdıkça yükler.",
  guideSteamStep3Title: "Sayfanın tamamını kopyala",
  guideSteamStep3Body: "Tümünü seç (Ctrl+A, Mac'de Cmd+A), sonra kopyala (Ctrl+C / Cmd+C).",
  guideSteamStep4Title: "Sihirbaza yapıştır",
  guideSteamStep4Body:
    "Metni sihirbazın Dosyalar adımındaki Steam kutusuna yapıştır — ya da .txt dosyası olarak kaydedip onu bırak. İngilizce ve Türkçe geçmişler ile USD/EUR/GBP/TRY fiyatları otomatik tanınır.",
  guideSteamDrop:
    "Satın alma geçmişi sayfasının metnini sihirbazın Steam kutusuna yapıştır (yukarıdaki gibi tümünü seç + kopyala), ya da o metni içeren bir .txt dosyasını bırak. Steam için ZIP yoktur.",
  guideSteamPitfall1: "Önce kaydırmazsan yalnızca şu ana kadar yüklenen satın almaları kopyalarsın — yılın tamamı sayfada olana kadar kaydır.",
  guideSteamPitfall2: "Tek bir satın almayı değil, sayfanın tamamını kopyala — sihirbaz yapıştırdığın metnin tamamını okur.",
  guideSteamPitfall3: "Ekstra hesap sayfaları gerekmez — satın alma geçmişi metni tek başına yeterlidir ve ödeme ayrıntıları Wrapped'ında asla saklanmaz.",

  deleteMyData: "Verilerimi sil",
  deleteTitle: "Verilerim silinsin mi?",
  deleteBody:
    "Bu işlem, oluşturduğun Wrapped'ı (istatistikler ve çıkartma görselleri dahil) bu tarayıcıdan kalıcı olarak siler ve oluşturucuyu sıfırlar. Bu geri alınamaz.",
  deleteCancel: "Verilerim kalsın",
  deleteConfirm: "Evet, her şeyi sil",
  deleteError: "Silme işlemi tamamlanamadı — lütfen tekrar dene.",

  downloadStats: "stats.json indir",
  downloadPng: "PNG indir",
  downloadAllPng: "Hepsini indir (ZIP)",
  pngRendering: "PNG oluşturuluyor…",
  pngAllProgress: "{total} PNG'den {done} tanesi hazır…",
  pngError: "PNG oluşturulamadı ({slide}). {error}",
  pngFailedSlides: "Bazı slaytlar oluşturulamadı: {slides}",
  cancel: "İptal et",
  exportVideoSoon: "Video dışa aktar — yakında",
  exportVideo: "Video dışa aktar",
  videoDialogTitle: "Filmini dışa aktar",
  videoFilmType: "Film türü",
  videoFilmNormal: "Film",
  videoFilmFast: "Hızlı kesim",
  videoDuration: "Süre: {time}",
  videoQuality: "Kalite",
  videoDraft: "Taslak 540p (hızlı)",
  videoFull: "Tam 1080p",
  videoMusic: "Müzik",
  videoMusicDefault: "Varsayılan parça",
  videoMusicCustom: "Kendi şarkın",
  videoMusicNone: "Müzik yok (sessiz)",
  videoChooseSong: "Şarkı seç…",
  videoAnalyzing: "Şarkın dinleniyor…",
  videoDetected: "{bpm} BPM algılandı · ilk vuruş {sec}. saniyede",
  videoBpm: "Tempo (BPM)",
  videoFirstBeat: "İlk vuruş (saniye)",
  videoPreview: "10 sn tıklamayla önizle",
  videoPreviewStop: "Önizlemeyi durdur",
  videoSongError: "O şarkı okunamadı. {error}",
  videoPickSongFirst: "Tempo bulabilmemiz için önce bir şarkı seç.",
  videoStart: "Oluşturmaya başla",
  videoRendering: "Oluşturuluyor… %{pct}",
  videoEta: "Yaklaşık {eta} kaldı",
  videoKeepOpen: "Oluşturulurken bu sekmeyi açık tut — kapatırsan ya da yenilersen video kaybolur.",
  videoDone: "Bitti — {filename} ({size})",
  videoDownloadAgain: "Tekrar indir",
  videoCancelled: "Oluşturma iptal edildi.",
  videoError: "Video dışa aktarma başarısız oldu. {error}",
  videoUnsupported: "Video dışa aktarma için masaüstü Chrome ya da Edge gerekir (WebCodecs zorunlu). PNG dışa aktarma her yerde çalışır.",
  themeLabel: "Tema",

  demoErrorTitle: "Wrapped açılamadı.",
  playErrorTitle: "Wrapped'ın yüklenemedi.",
  demoEmpty:
    "Henüz veri içeren slayt yok. Hızlı bir önizleme için “bun run demo” çalıştır ya da ana sayfadan kendi Wrapped'ını oluştur.",

  wizardTitle: "Wrapped'ını oluştur",
  wizardSubtitle: "Birkaç kısa adım. Dosyaların bu tarayıcıdan asla ayrılmaz.",
  stepFiles: "Dosyalar",
  stepYear: "Yıl ve saat dilimi",
  stepLanguage: "Slayt dili",
  stepWho: "Kimsin?",
  stepPrivacy: "Gizlilik",
  stepBuild: "Oluştur",
  back: "Geri",
  next: "Devam et",

  filesDropTitle: "Dışa aktarma dosyalarını buraya bırak",
  filesDropBody: "ZIP veya TXT dosyaları, bir kerede birkaç tane. Hiçbir şey yüklenmez — dosyalar yerelde okunur.",
  filesBrowse: "Dosya seç",
  filesSelected: "Seçili dosyalar",
  filesNone: "Henüz dosya yok.",
  removeFile: "{name} dosyasını kaldır",
  encryptedTitle: "Şifreli ZIP desteklenmiyor",
  encryptedBody: "Şifreli ZIP'ler desteklenmiyor — kaldır ya da şifresiz bir kopya ekle:",
  filesRuntimeLoading: "Tarayıcı oluşturucusu arka planda yükleniyor…",
  filesRuntimeReady: "Tarayıcı oluşturucusu hazır.",
  filesRuntimeError: "Oluşturucu başlatılamadı.",
  steamPasteTitle: "…ya da Steam satın alma geçmişini yapıştır",
  steamPasteBody: "Steam → kullanıcı adın → Hesap ayrıntıları → Satın alma geçmişi. Sayfa metnini kopyalayıp buraya yapıştır.",
  steamPastePlaceholder: "Steam satın alma geçmişi metnini yapıştır…",
  steamPasteButton: "Yapıştırılan metni kullan",
  mobileNote: "Telefonda büyük dışa aktarımlar (100–550 MB) belleği aşabilir. Bilgisayar kullanman önerilir.",
  detectedTitle: "Algılanan platformlar",
  statusReady: "Hazır",
  statusPartial: "Eksik",
  statusMissing: "Eklenmedi",
  statusUnknown: "Henüz taranmadı",
  unrecognizedTitle: "Tanınmadı",
  unrecognizedBody: "Bu dosyalar hiçbir platforma atanamadı. Doğru dosyalar için dışa aktarma kılavuzuna bak:",
  helpWhatsApp: "WhatsApp'ta her sohbeti dışa aktar (çıkartmalarının sayılması için “Medyayı ekle”yi seç), sonra sohbet ZIP'lerini buraya bırak.",
  helpInstagram: "Instagram'da: Ayarlar → Hesaplar Merkezi → Bilgilerini indir (JSON önerilir). ZIP'i buraya bırak.",
  helpReddit: "reddit.com/settings/data-request adresinden verilerini iste, sonra GDPR ZIP'ini buraya bırak.",
  helpGoogle: "takeout.google.com'dan bir Takeout oluştur (YouTube geçmişi, Arama, Play Store; Fotoğraflar için yalnızca sidecar'lar). ZIP'i buraya bırak.",
  helpSteam: "Steam satın alma geçmişi metnini buraya yapıştır — ya da onu içeren bir .txt dosyasını bırak.",
  filesNeedOne: "Devam etmek için en az bir tanınabilir dışa aktarım ekle.",
  scanError: "Bu dosyalar okunamadı.",

  yearLabel: "Yıl",
  yearHint:
    "Kasım'a kadar varsayılan olarak geçen yılı öneriyoruz — içinde bulunulan yılın Wrapped'ı ancak yıl kapanırken anlamlı olur. 1 Kasım'dan sonra içinde bulunulan yıla geçeriz.",
  timezoneLabel: "Saat dilimi",
  timezoneHint: "Saatler, seriler ve aktif günler bu saat diliminde sayılır — tarayıcından tahmin ettik.",
  timezonePlaceholder: "Saat dilimi ara… (ör. Europe/)",
  timezoneError: "Bir saat dilimi seç.",

  langEnBody: "En çok kullanılan kelimeler slaytları için İngilizce kelime listeleri.",
  langTrBody: "En çok kullanılan kelimeler slaytları için Türkçe kelime listeleri.",
  langAutoBody: "Otomatik: oluşturucu, mesajlarındaki bağlaçlara bakarak İngilizce mi Türkçe mi olduğunu ayırır. Emin değilsen, en iyisi budur.",

  whoBody:
    "Mesajlarını diğer herkesten ayırmak için, adının her dışa aktarımda geçtiği hâliyle birini seç. Bu bilgi cihazında kalır ve yalnızca sohbetlerin senin tarafını saymak için kullanılır.",
  whoWhatsApp: "WhatsApp adı",
  whoInstagram: "Instagram adı",
  whoReddit: "Reddit kullanıcı adı",
  whoCustomPlaceholder: "…ya da aynen göründüğü gibi yaz",
  whoAdd: "Ekle",
  whoSkip: "Geç — adlarım olmadan oluştur",
  whoSkipWarning:
    "Adın olmadan “sen ve diğer herkes” ayrımı yapan slaytlar (yanıt süreleri, sohbeti kimin başlattığı, payın) yalnızca toplamlarla yetinir.",
  whoEmpty: "Bu platform için ad algılanamadı — yukarıya kendininkini yazabilirsin.",
  whoLoading: "Dışa aktarımlarda adların aranıyor…",
  whoError: "Adların bulunamadı.",
  whoSelected: "{n} seçildi",

  privacyToggle: "Kişi adlarını gizle",
  privacyStepBody:
    "Kişiler baş harflere dönüşür (ör. A.), gruplar Grup 1, 2… olur ve alt diziler Topluluk 1, 2… olur — adlar en çok kullanılan kelimelerden de temizlenir. Wrapped'ın böylece güvenle paylaşılabilir.",

  buildBody: "Bu işlem tamamen tarayıcında çalışır ve büyük dışa aktarımlarda bir dakika sürebilir. Bu sekmeyi açık tut.",
  buildButton: "Wrapped'ımı oluştur",
  building: "Oluşturuluyor…",
  warningsTitle: "Oluşturma uyarılarla bitti",
  watchMine: "Wrapped'ımı izle",
  buildAgain: "Yeniden oluştur",
  buildError: "Oluşturma başarısız oldu.",
  buildStaleNotice: "O oluşturma sürerken yanıtların değişti, bu yüzden sonuç olarak saklanmadı. Güncel yanıtlarınla yeniden oluştur.",
  stageRuntime: "Oluşturucu yükleniyor",
  stageFiles: "Dosyaların okunuyor",
  stageWhatsapp: "WhatsApp",
  stageInstagram: "Instagram",
  stageReddit: "Reddit",
  stageGoogle: "Google ve YouTube",
  stageSteam: "Steam",
  stageOverall: "Genel toplamlar",
  stageDone: "Bitti",
  progressLabel: "Oluşturma ilerlemesi",
};

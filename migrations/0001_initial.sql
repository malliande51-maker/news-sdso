PRAGMA foreign_keys=ON;
CREATE TABLE roles (id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL);
INSERT INTO roles VALUES(1,'administrator'),(2,'editor');
CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT UNIQUE COLLATE NOCASE NOT NULL,password_hash TEXT NOT NULL,role_id INTEGER NOT NULL REFERENCES roles(id),active INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at INTEGER NOT NULL);
CREATE TABLE authors(id INTEGER PRIMARY KEY,name TEXT NOT NULL, bio TEXT DEFAULT '',active INTEGER DEFAULT 1);
CREATE TABLE categories(slug TEXT PRIMARY KEY,name TEXT NOT NULL,parent TEXT REFERENCES categories(slug),sort_order INTEGER DEFAULT 0);
INSERT INTO categories(slug,name,sort_order) VALUES
('andhra-pradesh','ఆంధ్రప్రదేశ్',1),('telangana','తెలంగాణ',2),('national','జాతీయం',3),('international','అంతర్జాతీయం',4),('politics','రాజకీయాలు',5),('cinema','సినిమా',6),('sports','క్రీడలు',7),('business','బిజినెస్',8),('technology','టెక్నాలజీ',9),('education-jobs','విద్య & ఉద్యోగాలు',10),('health','ఆరోగ్యం',11),('spirituality','ఆధ్యాత్మికం',12),('lifestyle','జీవనశైలి',13),('viral','వైరల్',14),('photos','ఫొటోలు',15),('videos','వీడియోలు',16);
INSERT INTO categories(slug,name,parent) VALUES
('andhra-pradesh/visakhapatnam','విశాఖపట్నం','andhra-pradesh'),('andhra-pradesh/vijayawada','విజయవాడ','andhra-pradesh'),('andhra-pradesh/guntur','గుంటూరు','andhra-pradesh'),('andhra-pradesh/tirupati','తిరుపతి','andhra-pradesh'),('andhra-pradesh/rajahmundry','రాజమండ్రి','andhra-pradesh'),('andhra-pradesh/kurnool','కర్నూలు','andhra-pradesh'),('andhra-pradesh/ananthapur','అనంతపురం','andhra-pradesh'),('andhra-pradesh/srikakulam','శ్రీకాకుళం','andhra-pradesh'),('andhra-pradesh/vizianagaram','విజయనగరం','andhra-pradesh'),('telangana/hyderabad','హైదరాబాద్','telangana'),('telangana/warangal','వరంగల్','telangana'),('telangana/karimnagar','కరీంనగర్','telangana');
CREATE TABLE media(id INTEGER PRIMARY KEY,object_key TEXT UNIQUE NOT NULL,alt TEXT NOT NULL,credit TEXT NOT NULL,license TEXT NOT NULL,mime TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE articles(id INTEGER PRIMARY KEY,category TEXT NOT NULL REFERENCES categories(slug),slug TEXT NOT NULL,headline TEXT NOT NULL,summary TEXT NOT NULL,body TEXT NOT NULL DEFAULT '',author_id INTEGER REFERENCES authors(id),media_id INTEGER REFERENCES media(id),status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','review','published','rejected','unpublished')),published_at TEXT,updated_at TEXT NOT NULL,breaking_until TEXT,featured INTEGER NOT NULL DEFAULT 0,seo_title TEXT DEFAULT '',seo_description TEXT DEFAULT '',ai_assisted INTEGER DEFAULT 0,views INTEGER NOT NULL DEFAULT 0,UNIQUE(category,slug));
CREATE INDEX articles_date ON articles(status,published_at DESC);
CREATE INDEX articles_category ON articles(category,status,published_at DESC);
CREATE INDEX articles_popular ON articles(status,views DESC);
CREATE TABLE rss_sources(id INTEGER PRIMARY KEY,name TEXT NOT NULL,url TEXT UNIQUE NOT NULL,category TEXT REFERENCES categories(slug),license_note TEXT NOT NULL DEFAULT '',terms_url TEXT DEFAULT '',enabled INTEGER DEFAULT 0,mode TEXT DEFAULT 'review' CHECK(mode IN ('review','links')),last_success TEXT,last_attempt TEXT,last_error TEXT,failures INTEGER DEFAULT 0,next_attempt TEXT,etag TEXT,last_modified TEXT);
CREATE TABLE incoming(id INTEGER PRIMARY KEY,source_id INTEGER NOT NULL REFERENCES rss_sources(id),original_url TEXT UNIQUE NOT NULL,normalized_title TEXT NOT NULL,headline TEXT NOT NULL,description TEXT NOT NULL,original_published TEXT,retrieved_at TEXT NOT NULL,category TEXT REFERENCES categories(slug),confidence REAL NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','drafted','rejected')),UNIQUE(source_id,normalized_title));
CREATE INDEX incoming_date ON incoming(original_published DESC);
CREATE INDEX incoming_title ON incoming(normalized_title);
CREATE TABLE article_sources(id INTEGER PRIMARY KEY,article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,publisher TEXT NOT NULL,url TEXT NOT NULL,original_published TEXT,UNIQUE(article_id,url));
CREATE TABLE feed_logs(id INTEGER PRIMARY KEY,source_id INTEGER NOT NULL REFERENCES rss_sources(id),checked_at TEXT NOT NULL,status TEXT NOT NULL,added INTEGER DEFAULT 0,message TEXT DEFAULT '');
CREATE INDEX feed_logs_date ON feed_logs(checked_at DESC);
CREATE TABLE article_tags(article_id INTEGER REFERENCES articles(id) ON DELETE CASCADE,tag TEXT NOT NULL,PRIMARY KEY(article_id,tag));
CREATE TABLE editorial_reviews(id INTEGER PRIMARY KEY,article_id INTEGER REFERENCES articles(id),user_id INTEGER REFERENCES users(id),decision TEXT NOT NULL,note TEXT,created_at TEXT NOT NULL);
CREATE TABLE site_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE advertisements(slot TEXT PRIMARY KEY,enabled INTEGER DEFAULT 0,ad_unit TEXT DEFAULT '');
INSERT INTO advertisements(slot) VALUES('home-top'),('home-feed'),('article-intro'),('article-mid'),('article-bottom'),('sidebar');
CREATE TABLE redirects(old_path TEXT PRIMARY KEY,new_path TEXT NOT NULL);
CREATE TABLE audit_logs(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),action TEXT NOT NULL,detail TEXT,created_at TEXT NOT NULL);
CREATE TABLE rate_limits(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires INTEGER NOT NULL);
CREATE TABLE subscriptions(email TEXT PRIMARY KEY,created_at TEXT NOT NULL);
CREATE TABLE contact_messages(id INTEGER PRIMARY KEY,email TEXT NOT NULL,message TEXT NOT NULL,created_at TEXT NOT NULL);
-- Candidate publishers deliberately disabled. Directory URLs must be converted to verified XML endpoints.
INSERT INTO rss_sources(name,url,category,license_note,terms_url,enabled) VALUES
('PIB – Government press releases','https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1','national','PIB permits accurate reproduction of its own material with attribution; excludes third-party material. Review the applicable release rights; official source is intended for editorial research only.','https://www.pib.gov.in/ContentPage.aspx?lang=1&menuid=597&reg=20',1),
('ABP Desam (candidate)','https://telugu.abplive.com/andhra-pradesh/feed','andhra-pradesh','','https://telugu.abplive.com/disclaimer',0),
('Samayam Telugu (candidate)','https://telugu.samayam.com/rss','national','','https://economictimes.indiatimes.com/rss.cms',0),
('Oneindia Telugu (candidate)','https://telugu.oneindia.com/rss','national','','',0);

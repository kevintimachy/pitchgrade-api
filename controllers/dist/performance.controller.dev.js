"use strict";

var mongoose = require("mongoose");

var Performance = require("../models/Performance");

exports.getPerformance = function _callee(req, res, next) {
  var filters, performances;
  return regeneratorRuntime.async(function _callee$(_context) {
    while (1) {
      switch (_context.prev = _context.next) {
        case 0:
          _context.prev = 0;
          filters = {
            academyId: req.academyId
          };

          if (!req.query.playerId) {
            _context.next = 6;
            break;
          }

          if (mongoose.Types.ObjectId.isValid(req.query.playerId)) {
            _context.next = 5;
            break;
          }

          return _context.abrupt("return", res.status(400).json({
            message: "Invalid playerId"
          }));

        case 5:
          filters.playerId = req.query.playerId;

        case 6:
          if (!req.query.teamId) {
            _context.next = 10;
            break;
          }

          if (mongoose.Types.ObjectId.isValid(req.query.teamId)) {
            _context.next = 9;
            break;
          }

          return _context.abrupt("return", res.status(400).json({
            message: "Invalid teamId"
          }));

        case 9:
          filters.teamId = req.query.teamId;

        case 10:
          if (!req.query.matchId) {
            _context.next = 14;
            break;
          }

          if (mongoose.Types.ObjectId.isValid(req.query.matchId)) {
            _context.next = 13;
            break;
          }

          return _context.abrupt("return", res.status(400).json({
            message: "Invalid matchId"
          }));

        case 13:
          filters.matchId = req.query.matchId;

        case 14:
          if (req.query.from || req.query.to) {
            filters.matchDate = {};
            if (req.query.from) filters.matchDate.$gte = new Date(req.query.from);
            if (req.query.to) filters.matchDate.$lte = new Date(req.query.to);
          }

          _context.next = 17;
          return regeneratorRuntime.awrap(Performance.find(filters).sort({
            matchDate: -1
          }).lean());

        case 17:
          performances = _context.sent;
          return _context.abrupt("return", res.json({
            count: performances.length,
            performances: performances
          }));

        case 21:
          _context.prev = 21;
          _context.t0 = _context["catch"](0);
          return _context.abrupt("return", next(_context.t0));

        case 24:
        case "end":
          return _context.stop();
      }
    }
  }, null, null, [[0, 21]]);
};

var bcrypt = require("bcryptjs");

var jwt = require("jsonwebtoken");

var Academy = require("../models/Academy");

var User = require("../models/User");